import { ChildProcess, spawn, exec } from 'child_process';
import * as os from 'os';
import * as vscode from 'vscode';
import { SshBridge } from './sshBridge';

export interface TunnelStartResult {
  active: boolean;
  remotePort: number;
  shifted: boolean;
}

export class TunnelManager implements vscode.Disposable {
  private tunnelProcess: ChildProcess | null = null;
  private currentHost: string | null = null;
  private remoteBindPort: number | null = null;
  private localTargetPort: number = 7897;

  public static isLoopbackHost(host: string): boolean {
    const h = (host || '').trim().toLowerCase();
    return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
  }

  public isTunnelActive(): boolean {
    return (
      this.tunnelProcess !== null &&
      !this.tunnelProcess.killed &&
      this.tunnelProcess.exitCode === null
    );
  }

  public getActiveHost(): string | null {
    return this.currentHost;
  }

  public getRemoteBindPort(): number | null {
    return this.isTunnelActive() ? this.remoteBindPort : null;
  }

  public getLocalTargetPort(): number {
    return this.localTargetPort;
  }

  /**
   * Find the preferred port or first free fallback port on the remote host.
   */
  private async findAvailableRemotePort(targetHost: string, preferredPort: number): Promise<number> {
    const candidates = [preferredPort, 17897, 17898, 17899, 17900, 17901, 17902, 17903, 17904, 17905]
      .filter((v, i, a) => a.indexOf(v) === i);

    const probeCmd = `if command -v python3 >/dev/null 2>&1; then python3 -c "
import socket
for p in [${candidates.join(',')}]:
    s = socket.socket()
    s.settimeout(0.4)
    try:
        if s.connect_ex(('127.0.0.1', p)) != 0:
            print(f'FREE_PORT:{p}')
            break
    finally:
        s.close()
"; else for p in ${candidates.join(' ')}; do if ! timeout 1 bash -c "cat < /dev/null > /dev/tcp/127.0.0.1/$p" 2>/dev/null; then echo "FREE_PORT:$p"; break; fi; done; fi`;

    try {
      const res = await SshBridge.execRemote(targetHost, probeCmd, 6000);
      const match = res.stdout.match(/FREE_PORT:(\d+)/);
      if (match) {
        return Number(match[1]);
      }
    } catch {
      // Fallback to preferred port if probe fails
    }

    return preferredPort;
  }

  /**
   * Backward-compatible startTunnel wrapper.
   */
  public async startTunnel(targetHost: string, remotePort = 7897, localPort = 7897): Promise<boolean> {
    const result = await this.startTunnelWithFallback(targetHost, remotePort, localPort);
    return result.active;
  }

  /**
   * Start dynamic SSH reverse tunnel, automatically avoiding already-occupied remote ports.
   */
  public async startTunnelWithFallback(
    targetHost: string,
    preferredRemotePort = 7897,
    localPort = 7897
  ): Promise<TunnelStartResult> {
    const trimmedHost = (targetHost || '').trim();
    if (!trimmedHost) {
      return { active: false, remotePort: preferredRemotePort, shifted: false };
    }

    // Reuse active tunnel if targeting the same SSH host and local proxy port
    if (
      this.isTunnelActive() &&
      this.currentHost === trimmedHost &&
      this.localTargetPort === localPort &&
      this.remoteBindPort !== null
    ) {
      return {
        active: true,
        remotePort: this.remoteBindPort,
        shifted: this.remoteBindPort !== preferredRemotePort
      };
    }

    // Stop any previous tunnel before allocating a new one
    this.stopTunnel();

    const freePort = await this.findAvailableRemotePort(trimmedHost, preferredRemotePort);
    const portsToTry = freePort === preferredRemotePort
      ? [preferredRemotePort, 17897, 17898, 17899]
      : [freePort, 17898, 17899, 17900];

    for (const candidatePort of portsToTry.filter((v, i, a) => a.indexOf(v) === i)) {
      const ok = await this.trySpawnTunnel(trimmedHost, candidatePort, localPort);
      if (ok) {
        return {
          active: true,
          remotePort: candidatePort,
          shifted: candidatePort !== preferredRemotePort
        };
      }
      this.stopTunnel();
    }

    return { active: false, remotePort: preferredRemotePort, shifted: false };
  }

  private async trySpawnTunnel(trimmedHost: string, remotePort: number, localPort: number): Promise<boolean> {
    this.currentHost = trimmedHost;
    this.remoteBindPort = remotePort;
    this.localTargetPort = localPort;

    try {
      const hostArgs = trimmedHost.split(/\s+/).filter(Boolean);
      // Note: ExitOnForwardFailure=no prevents unrelated RemoteForward entries in user's ~/.ssh/config
      // from aborting our dedicated candidatePort tunnel; we verify candidatePort explicitly via stderr + probe.
      const args = [
        '-N',
        '-o', 'BatchMode=yes',
        '-o', 'ConnectTimeout=5',
        '-o', 'ExitOnForwardFailure=no',
        '-o', 'ServerAliveInterval=15',
        '-o', 'ServerAliveCountMax=3',
        '-R',
        `${remotePort}:127.0.0.1:${localPort}`,
        ...hostArgs
      ];

      let targetForwardFailed = false;

      this.tunnelProcess = spawn('ssh', args, {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
        detached: false
      });

      this.tunnelProcess.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        if (
          text.includes(`remote port forwarding failed for listen port ${remotePort}`) ||
          text.includes(`Permission denied`) ||
          text.includes(`Could not resolve hostname`)
        ) {
          targetForwardFailed = true;
        }
      });

      this.tunnelProcess.on('exit', () => {
        this.tunnelProcess = null;
        this.remoteBindPort = null;
      });

      this.tunnelProcess.on('error', () => {
        this.tunnelProcess = null;
        this.remoteBindPort = null;
      });

      // Poll up to 2000ms for SSH handshake
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        if (targetForwardFailed || !this.isTunnelActive()) {
          return false;
        }
      }

      // Verify remote port is actually reachable on remote loopback
      const verifyCmd = `timeout 1 bash -c "cat < /dev/null > /dev/tcp/127.0.0.1/${remotePort}" 2>/dev/null && echo "PORT_OK"`;
      const verifyRes = await SshBridge.execRemote(trimmedHost, verifyCmd, 3500);
      return verifyRes.stdout.includes('PORT_OK') && this.isTunnelActive() && !targetForwardFailed;
    } catch {
      this.tunnelProcess = null;
      this.remoteBindPort = null;
      return false;
    }
  }

  public stopTunnel(): void {
    if (this.tunnelProcess) {
      try {
        if (os.platform() === 'win32' && this.tunnelProcess.pid) {
          exec(`taskkill /PID ${this.tunnelProcess.pid} /F /T`, () => {});
        } else {
          this.tunnelProcess.kill('SIGTERM');
        }
      } catch {
        // Ignore kill errors
      }
      this.tunnelProcess = null;
    }
    this.remoteBindPort = null;
  }

  public dispose(): void {
    this.stopTunnel();
  }
}
