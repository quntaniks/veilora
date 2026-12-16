package vpn

import (
	"errors"
	"fmt"
	"io"
	"net/netip"
	"strconv"
	"strings"
	"unsafe"

	"github.com/tailscale/wf"
	"golang.org/x/sys/windows"
)

// Match the GUID returned by tapctl, never an adapter selected by name or default route.
func tapLUID(id string) (uint64, error) {
	if !adapterGUID.MatchString(id) {
		return 0, errors.New("missing TAP identity")
	}
	size := uint32(15000)
	for {
		buf := make([]byte, size)
		first := (*windows.IpAdapterAddresses)(unsafe.Pointer(&buf[0]))
		err := windows.GetAdaptersAddresses(windows.AF_UNSPEC, windows.GAA_FLAG_INCLUDE_ALL_INTERFACES, 0, first, &size)
		if errors.Is(err, windows.ERROR_BUFFER_OVERFLOW) {
			continue
		}
		if err != nil {
			return 0, err
		}
		for a := first; a != nil; a = a.Next {
			if a.Luid != 0 && strings.EqualFold(windows.BytePtrToString(a.AdapterName), id) {
				return a.Luid, nil
			}
		}
		return 0, errors.New("bundled TAP interface not found")
	}
}

// Rules share one private sublayer. Higher priority exceptions apply only
// within it, so they cannot override another provider's block policy.
func tunnelRules(luid uint64, relay netip.AddrPort) []wf.Rule {
	var rules []wf.Rule
	for _, layer := range []wf.LayerID{wf.LayerOutboundTransportV4, wf.LayerOutboundTransportV6} {
		rules = append(rules, wf.Rule{Layer: layer, Weight: 10, Action: wf.ActionBlock, Conditions: []*wf.Match{
			{Field: wf.FieldFlags, Op: wf.MatchTypeFlagsNoneSet, Value: uint32(1)}, // IS_LOOPBACK
			{Field: wf.FieldIPLocalInterface, Op: wf.MatchTypeNotEqual, Value: luid},
		}})
		if relay.Addr().Is4() == (layer == wf.LayerOutboundTransportV4) {
			for _, proto := range []uint8{windows.IPPROTO_TCP, windows.IPPROTO_UDP} {
				rules = append(rules, wf.Rule{Layer: layer, Weight: 20, Action: wf.ActionPermit, Conditions: []*wf.Match{
					{Field: wf.FieldIPRemoteAddress, Op: wf.MatchTypeEqual, Value: relay.Addr()},
					{Field: wf.FieldIPRemotePort, Op: wf.MatchTypeEqual, Value: relay.Port()},
					{Field: wf.FieldIPProtocol, Op: wf.MatchTypeEqual, Value: proto},
				}})
			}
		}
	}
	return rules
}

func startTunnelGuard(active Engine, ip string) (io.Closer, error) {
	e, ok := active.(*OpenVPNEngine)
	if !ok {
		return nil, errors.New("expected OpenVPN")
	}
	e.mu.Lock()
	id, port := e.adapterID, e.remotePort
	e.mu.Unlock()
	addr, err := netip.ParseAddr(ip)
	if err != nil || !addr.IsGlobalUnicast() {
		return nil, errors.New("invalid relay IP")
	}
	n, err := strconv.ParseUint(port, 10, 16)
	if err != nil || n == 0 {
		return nil, errors.New("invalid relay port")
	}
	luid, err := tapLUID(id)
	if err != nil {
		return nil, err
	}
	session, err := wf.New(&wf.Options{Name: "Veilora OpenVPN", Dynamic: true})
	if err != nil {
		return nil, err
	}
	success := false
	defer func() {
		if !success {
			_ = session.Close()
		}
	}()
	guid, err := windows.GenerateGUID()
	if err != nil {
		return nil, err
	}
	sub := wf.SublayerID(guid)
	if err = session.AddSublayer(&wf.Sublayer{ID: sub, Name: "Veilora OpenVPN", Weight: 0x7000}); err != nil {
		return nil, err
	}
	for _, rule := range tunnelRules(luid, netip.AddrPortFrom(addr, uint16(n))) {
		guid, err := windows.GenerateGUID()
		if err != nil {
			return nil, err
		}
		rule.ID, rule.Name, rule.Sublayer = wf.RuleID(guid), "Veilora tunnel protection", sub
		if err = session.AddRule(&rule); err != nil {
			return nil, fmt.Errorf("filter traffic: %w", err)
		}
	}
	success = true
	return session, nil
}
