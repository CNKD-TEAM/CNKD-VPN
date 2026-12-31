"""Read-only ADB checks for a dedicated Android emulator with one VPN under test.

Use once with --connected after connecting, then again without it after tapping
disconnect. The default package can be overridden for a local test build.
"""
import argparse
import re
import subprocess
import time


def check(serial, package, connected):
    def shell(*args):
        result = subprocess.run(
            ['adb', '-s', serial, 'shell', *args], check=True,
            stdout=subprocess.PIPE, timeout=12, encoding='utf-8', errors='replace')
        return result.stdout

    deadline = time.monotonic() + 5
    while True:
        interfaces = shell('ip', 'link', 'show')
        services = shell('dumpsys', 'activity', 'services', package)
        notices = shell('dumpsys', 'notification')
        if not re.search(r'^\d+: lo:', interfaces, re.M) or 'ACTIVITY MANAGER' not in services or 'Notification' not in notices:
            raise RuntimeError('Missing Android diagnostics')
        if 'Permission Denial' in services or 'Permission Denial' in notices:
            raise RuntimeError('Device denied dumpsys')
        state = {
            'tun': bool(re.search(r'^\d+: tun\d+:', interfaces, re.M)),
            'service': any('ServiceRecord{' in line and package+'/' in line and '.Tunnel}' in line
                           for line in services.splitlines()),
            'notification': any('NotificationRecord(' in line and 'pkg='+package+' ' in line and 'id=35 ' in line
                                for line in notices.splitlines()),
        }
        if all(flag == connected for flag in state.values()):
            print('PASS', state)
            return
        if time.monotonic() >= deadline:
            raise AssertionError(state)
        time.sleep(.2)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--serial', required=True)
    parser.add_argument('--package', default='fun.cnkd.qingyang')
    parser.add_argument('--connected', action='store_true')
    args = parser.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9_.]+', args.package):
        parser.error('Invalid package name')
    check(args.serial, args.package, args.connected)
