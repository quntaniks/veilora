package vpn

import (
	"context"
	"encoding/base64"
	"net"
	"testing"
	"time"
)

func TestParseOpenVPNTCPPort(t *testing.T) {
	tcpCfg := base64.StdEncoding.EncodeToString([]byte("client\nproto tcp\nremote 1.2.3.4 443\n"))
	if got := parseOpenVPNTCPPort(tcpCfg); got != 443 {
		t.Fatalf("expected 443, got %d", got)
	}

	udpCfg := base64.StdEncoding.EncodeToString([]byte("client\nproto udp\nremote 1.2.3.4 1194\n"))
	if got := parseOpenVPNTCPPort(udpCfg); got != 0 {
		t.Fatalf("expected 0 for udp config, got %d", got)
	}
}

func TestTCPPingLocalListener(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	defer ln.Close()

	port := ln.Addr().(*net.TCPAddr).Port
	ms, ok := tcpPing(context.Background(), "127.0.0.1", port, time.Second)
	if !ok || ms < 1 {
		t.Fatalf("expected ok=true and ms>=1, got ok=%v ms=%d", ok, ms)
	}
}
