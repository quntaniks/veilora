package vpn

import (
	"context"
	"time"
)

// TrafficStats represents real-time VPN tunnel throughput in bits per second.
type TrafficStats struct {
	UploadBps   uint64 `json:"uploadBps"`
	DownloadBps uint64 `json:"downloadBps"`
}

// TrafficMonitor polls the active VPN tunnel interface byte counters once per second
// and emits throughput samples while connected.
type TrafficMonitor struct {
	sampleFn func(EngineType) (rxBytes uint64, txBytes uint64, ok bool)
}

// NewTrafficMonitor creates a TrafficMonitor using the platform interface sampler.
func NewTrafficMonitor() *TrafficMonitor {
	return &TrafficMonitor{
		sampleFn: sampleTunnelTraffic,
	}
}

// Run blocks until ctx is canceled, sampling tunnel traffic every second when connected.
func (tm *TrafficMonitor) Run(
	ctx context.Context,
	statusFn func() (connected bool, engine EngineType),
	onSample func(TrafficStats),
) {
	if tm == nil || statusFn == nil || onSample == nil {
		return
	}

	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	var (
		hasPrev   bool
		prevRx    uint64
		prevTx    uint64
		prevTime  time.Time
		wasActive bool
	)

	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			connected, engine := statusFn()
			if !connected {
				if wasActive {
					onSample(TrafficStats{})
				}
				hasPrev = false
				wasActive = false
				continue
			}
			wasActive = true

			rx, tx, ok := tm.sampleFn(engine)
			if !ok {
				hasPrev = false
				continue
			}

			if !hasPrev {
				prevRx = rx
				prevTx = tx
				prevTime = now
				hasPrev = true
				continue
			}

			elapsed := now.Sub(prevTime).Seconds()
			if elapsed <= 0 {
				continue
			}

			rxDelta := counterDelta(prevRx, rx)
			txDelta := counterDelta(prevTx, tx)
			prevRx = rx
			prevTx = tx
			prevTime = now

			onSample(TrafficStats{
				DownloadBps: uint64(float64(rxDelta*8) / elapsed),
				UploadBps:   uint64(float64(txDelta*8) / elapsed),
			})
		}
	}
}

func counterDelta(prev, curr uint64) uint64 {
	if curr >= prev {
		return curr - prev
	}
	// Handle 32-bit MIB_IFROW counter wraparound.
	if prev <= uint64(^uint32(0)) {
		return (uint64(^uint32(0)) - prev) + curr + 1
	}
	return 0
}
