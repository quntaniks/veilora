//go:build windows

package vpn

import (
	"math"
	"net"
	"strings"

	"golang.org/x/sys/windows"
)

const (
	ifTypePropVirtual = 53
	ifTypeTunnel      = 131
)

func sampleTunnelTraffic(_ EngineType) (rxBytes uint64, txBytes uint64, ok bool) {
	ifaces, err := net.Interfaces()
	if err != nil {
		return 0, 0, false
	}

	var fallbackRx, fallbackTx uint64
	var hasFallback bool

	for _, iface := range ifaces {
		if iface.Flags&net.FlagLoopback != 0 || iface.Flags&net.FlagUp == 0 || iface.Index <= 0 || iface.Index > math.MaxUint32 {
			continue
		}

		var row windows.MibIfRow
		row.Index = uint32(iface.Index)
		if err := windows.GetIfEntry(&row); err != nil {
			continue
		}

		descr := strings.ToLower(string(row.Descr[:row.DescrLen]))
		name := strings.ToLower(iface.Name)

		if isVPNInterface(name, descr, row.Type) {
			return uint64(row.InOctets), uint64(row.OutOctets), true
		}

		if !hasFallback && (row.InOctets > 0 || row.OutOctets > 0) {
			fallbackRx = uint64(row.InOctets)
			fallbackTx = uint64(row.OutOctets)
			hasFallback = true
		}
	}

	if hasFallback {
		return fallbackRx, fallbackTx, true
	}
	return 0, 0, false
}

func isVPNInterface(name, descr string, ifType uint32) bool {
	if ifType == ifTypePropVirtual || ifType == ifTypeTunnel {
		return true
	}
	for _, kw := range []string{"tap", "wintun", "openvpn", "softether", "vpn", "veilora"} {
		if strings.Contains(name, kw) || strings.Contains(descr, kw) {
			return true
		}
	}
	return false
}
