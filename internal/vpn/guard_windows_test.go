package vpn

import (
	"github.com/tailscale/wf"
	"net/netip"
	"testing"
)

func TestTunnelRules(t *testing.T) {
	for _, endpoint := range []string{"192.0.2.1:443", "[2001:db8::1]:1194"} {
		relay := netip.MustParseAddrPort(endpoint)
		blocks := map[wf.LayerID]bool{}
		permits := 0
		for _, rule := range tunnelRules(123, relay) {
			if rule.Action == wf.ActionBlock {
				blocks[rule.Layer] = true
				if len(rule.Conditions) != 2 || rule.Conditions[1].Value != uint64(123) || rule.Conditions[1].Op != wf.MatchTypeNotEqual {
					t.Fatal("incorrect TAP exclusion")
				}
			} else {
				permits++
				if len(rule.Conditions) != 3 || rule.Conditions[0].Value != relay.Addr() || rule.Conditions[1].Value != relay.Port() || rule.Weight <= 10 {
					t.Fatal("incorrect relay exception")
				}
			}
		}
		if !blocks[wf.LayerOutboundTransportV4] || !blocks[wf.LayerOutboundTransportV6] || permits != 2 {
			t.Fatal("incomplete rules")
		}
	}
}
