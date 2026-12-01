//go:build !windows

package vpn

func sampleTunnelTraffic(_ EngineType) (rxBytes uint64, txBytes uint64, ok bool) {
	return 0, 0, false
}
