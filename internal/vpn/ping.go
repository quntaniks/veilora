package vpn

import (
	"context"
	"encoding/base64"
	"net"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/irbis-sh/zen-desktop/internal/vpngate"
)

const (
	pingTimeout  = 1500 * time.Millisecond
	pingCacheTTL = 60 * time.Second
	pingWorkers  = 16
	pingBatchSz  = 25
)

type cachedPing struct {
	ms        int
	expiresAt time.Time
}

// PingProber measures real network RTT from this machine to VPNGate servers
// using TCP port connect with an ICMP echo fallback.
type PingProber struct {
	mu    sync.Mutex
	cache map[string]cachedPing
}

// NewPingProber creates a PingProber with an in-memory TTL cache.
func NewPingProber() *PingProber {
	return &PingProber{
		cache: make(map[string]cachedPing),
	}
}

// ProbeBatch measures real RTT for servers in chunks (prioritizing the first chunk)
// and invokes onBatch with hostName -> pingMs maps as each chunk completes.
func (p *PingProber) ProbeBatch(ctx context.Context, servers []vpngate.Server, onBatch func(map[string]int)) {
	if p == nil || len(servers) == 0 || onBatch == nil {
		return
	}

	for start := 0; start < len(servers); start += pingBatchSz {
		if ctx.Err() != nil {
			return
		}
		end := start + pingBatchSz
		if end > len(servers) {
			end = len(servers)
		}
		results := p.probeSlice(ctx, servers[start:end])
		if len(results) > 0 && ctx.Err() == nil {
			onBatch(results)
		}
	}
}

func (p *PingProber) probeSlice(ctx context.Context, servers []vpngate.Server) map[string]int {
	results := make(map[string]int, len(servers))
	var resMu sync.Mutex

	jobs := make(chan vpngate.Server, len(servers))
	for _, s := range servers {
		jobs <- s
	}
	close(jobs)

	workers := pingWorkers
	if len(servers) < workers {
		workers = len(servers)
	}

	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for s := range jobs {
				if ctx.Err() != nil {
					return
				}
				if ms, ok := p.getCached(s.IP); ok {
					resMu.Lock()
					results[s.HostName] = ms
					resMu.Unlock()
					continue
				}
				ms := probeServerRTT(ctx, s)
				if ms > 0 {
					p.setCached(s.IP, ms)
					resMu.Lock()
					results[s.HostName] = ms
					resMu.Unlock()
				}
			}
		}()
	}
	wg.Wait()
	return results
}

func (p *PingProber) getCached(ip string) (int, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	entry, ok := p.cache[ip]
	if !ok || time.Now().After(entry.expiresAt) {
		return 0, false
	}
	return entry.ms, true
}

func (p *PingProber) setCached(ip string, ms int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.cache[ip] = cachedPing{
		ms:        ms,
		expiresAt: time.Now().Add(pingCacheTTL),
	}
}

func probeServerRTT(ctx context.Context, s vpngate.Server) int {
	if s.IP == "" {
		return 0
	}

	if port := parseOpenVPNTCPPort(s.OpenVPNConfigBase64); port > 0 {
		if ms, ok := tcpPing(ctx, s.IP, port, pingTimeout); ok {
			return ms
		}
	}

	if ms, ok := icmpPing(s.IP, pingTimeout); ok {
		return ms
	}

	// Fallback to common VPN/HTTPS ports when ICMP is filtered.
	for _, port := range []int{443, 1194} {
		if ms, ok := tcpPing(ctx, s.IP, port, pingTimeout); ok {
			return ms
		}
	}

	return 0
}

func tcpPing(ctx context.Context, ip string, port int, timeout time.Duration) (int, bool) {
	dialer := net.Dialer{Timeout: timeout}
	addr := net.JoinHostPort(ip, strconv.Itoa(port))
	start := time.Now()
	conn, err := dialer.DialContext(ctx, "tcp", addr)
	if err != nil {
		return 0, false
	}
	_ = conn.Close()
	ms := int(time.Since(start).Milliseconds())
	if ms < 1 {
		ms = 1
	}
	return ms, true
}

func parseOpenVPNTCPPort(configB64 string) int {
	if configB64 == "" {
		return 0
	}
	raw, err := base64.StdEncoding.DecodeString(configB64)
	if err != nil {
		return 0
	}
	var isTCP bool
	var port int
	for _, line := range strings.Split(string(raw), "\n") {
		fields := strings.Fields(strings.TrimSpace(line))
		if len(fields) < 2 {
			continue
		}
		switch strings.ToLower(fields[0]) {
		case "proto":
			if strings.HasPrefix(strings.ToLower(fields[1]), "tcp") {
				isTCP = true
			}
		case "remote":
			if len(fields) >= 3 {
				if p, err := strconv.Atoi(fields[2]); err == nil && p > 0 && p <= 65535 {
					port = p
				}
			}
		}
	}
	if isTCP && port > 0 {
		return port
	}
	return 0
}
