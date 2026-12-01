package app

import "github.com/irbis-sh/zen-desktop/internal/vpn"

const (
	eventVPNStatusChanged = "vpn:statusChanged"
	eventVPNTraffic       = "vpn:traffic"
	eventVPNPings         = "vpn:pings"
)

func (e *frontendEvents) OnVPNStatusChanged(info vpn.ConnectionInfo) {
	e.emit(eventVPNStatusChanged, info)
}

func (e *frontendEvents) OnVPNTraffic(stats vpn.TrafficStats) {
	e.emit(eventVPNTraffic, stats)
}

func (e *frontendEvents) OnVPNPings(pings map[string]int) {
	e.emit(eventVPNPings, pings)
}
