//go:build windows

package vpn

import (
	"encoding/binary"
	"math"
	"net"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	iphlpapi            = windows.NewLazySystemDLL("iphlpapi.dll")
	procIcmpCreateFile  = iphlpapi.NewProc("IcmpCreateFile")
	procIcmpCloseHandle = iphlpapi.NewProc("IcmpCloseHandle")
	procIcmpSendEcho    = iphlpapi.NewProc("IcmpSendEcho")
)

type icmpEchoReply struct {
	Address       uint32
	Status        uint32
	RoundTripTime uint32
	DataSize      uint16
	Reserved      uint16
	Data          uintptr
	Options       struct {
		TTL         byte
		Tos         byte
		Flags       byte
		OptionsSize byte
		OptionsData uintptr
	}
}

func icmpPing(ipStr string, timeout time.Duration) (int, bool) {
	ip := net.ParseIP(ipStr).To4()
	if ip == nil {
		return 0, false
	}

	handle, _, _ := procIcmpCreateFile.Call()
	if handle == 0 || handle == uintptr(windows.InvalidHandle) {
		return 0, false
	}
	defer procIcmpCloseHandle.Call(handle)

	destAddr := binary.LittleEndian.Uint32(ip)
	payload := [8]byte{'v', 'e', 'i', 'l', 'o', 'r', 'a', '1'}
	var replyBuf [unsafe.Sizeof(icmpEchoReply{}) + 32]byte

	msVal := timeout.Milliseconds()
	if msVal <= 0 {
		msVal = 1500
	} else if msVal > math.MaxUint32 {
		msVal = math.MaxUint32
	}
	timeoutMs := uint32(msVal)

	ret, _, _ := procIcmpSendEcho.Call(
		handle,
		uintptr(destAddr),
		uintptr(unsafe.Pointer(&payload[0])), // #nosec G103 -- Win32 IcmpSendEcho requires raw buffer pointers
		uintptr(len(payload)),
		0,
		uintptr(unsafe.Pointer(&replyBuf[0])), // #nosec G103 -- Win32 IcmpSendEcho requires raw reply buffer pointer
		uintptr(len(replyBuf)),
		uintptr(timeoutMs),
	)
	if ret == 0 {
		return 0, false
	}

	reply := (*icmpEchoReply)(unsafe.Pointer(&replyBuf[0])) // #nosec G103 -- Win32 ICMP_ECHO_REPLY sits at start of replyBuf
	if reply.Status != 0 {
		return 0, false
	}

	ms := int(reply.RoundTripTime)
	if ms < 1 {
		ms = 1
	}
	return ms, true
}
