import * as net from 'net';
import * as vscode from 'vscode';
import { TunnelManager } from './tunnelManager';
import { SshBridge } from './sshBridge';
import { RemoteDeployer } from './remoteDeployer';

export interface EffectiveEndpoint {
  host: string;
  port: number;
  isTunnel: boolean;
  isDirectRemote: boolean;
  localPort: number;
  shifted: boolean;
}

export class ProxyController implements vscode.Disposable {
  private tunnelManager: TunnelManager;
  private deployer: RemoteDeployer;
  private cachedEnabledState: boolean = true;

  constructor() {
    this.tunnelManager = new TunnelManager();
    this.deployer = new RemoteDeployer();
  }

  public getTunnelManager(): TunnelManager {
    return this.tunnelManager;
  }

  public getDeployer(): RemoteDeployer {
    return this.deployer;
  }

  /**
   * Decode host alias from VS Code Remote-SSH authority.
   * VS Code Remote-SSH encodes authority as: ssh-remote+<hex-encoded-json> or ssh-remote+<plain-host>
   */
  public static parseRemoteHostFromAuthority(rawAuth: string): string | null {
    if (!rawAuth || !rawAuth.startsWith('ssh-remote+')) {
      return null;
    }
    const payload = rawAuth.substring('ssh-remote+'.length);

    // 1. Check if hex-encoded JSON (VS Code Remote-SSH standard format)
    if (/^[0-9a-fA-F]+$/.test(payload) && payload.length % 2 === 0) {
      try {
        const decoded = Buffer.from(payload, 'hex').toString('utf8');
        if (decoded.startsWith('{') && decoded.endsWith('}')) {
          const parsed = JSON.parse(decoded);
          const rawHost = (parsed.hostName || parsed.hostname || parsed.host || '').trim();
          if (rawHost) {
            const port = parsed.port ? Number(parsed.port) : undefined;
            const user = parsed.user ? String(parsed.user).trim() : undefined;
            if (port && port !== 22) {
              const target = user ? `${user}@${rawHost}` : rawHost;
              return `-p ${port} ${target}`;
            }
            return user ? `${user}@${rawHost}` : rawHost;
          }
        }
      } catch {
        // Fallback to direct decoding
      }
    }

    // 2. Fallback to URI-encoded / plain string
    try {
      const decoded = decodeURIComponent(payload).trim();
      if (decoded) {
        return decoded;
      }
    } catch {
      // fallback
    }

    return payload.trim() || null;
  }

  /**
   * Auto-detect remote host alias from VS Code remote workspace.
   */
  public detectRemoteHost(): string | null {
    if (vscode.env.remoteName !== 'ssh-remote') {
      return null;
    }

    // 1. Check workspace folders authority
    const folders = vscode.workspace.workspaceFolders;
    if (folders && folders.length > 0) {
      for (const f of folders) {
        const host = ProxyController.parseRemoteHostFromAuthority(f.uri.authority);
        if (host) {
          return host;
        }
      }
    }

    // 2. Check active text editor document authority
    const editorUri = vscode.window.activeTextEditor?.document.uri;
    if (editorUri && editorUri.authority) {
      const host = ProxyController.parseRemoteHostFromAuthority(editorUri.authority);
      if (host) {
        return host;
      }
    }

    // 3. Check workspace file authority
    const wsFile = vscode.workspace.workspaceFile;
    if (wsFile && wsFile.authority) {
      const host = ProxyController.parseRemoteHostFromAuthority(wsFile.authority);
      if (host) {
        return host;
      }
    }

    // 4. Check visible tab groups
    for (const group of vscode.window.tabGroups.all) {
      for (const tab of group.tabs) {
        const inputUri = (tab.input as any)?.uri;
        if (inputUri && inputUri.authority) {
          const host = ProxyController.parseRemoteHostFromAuthority(inputUri.authority);
          if (host) {
            return host;
          }
        }
      }
    }

    // 5. Fallback to user-configured remote host (if explicitly set, otherwise null)
    const config = vscode.workspace.getConfiguration('antigravityRemoteProxy');
    const configured = config.get<string>('remoteHost', '').trim();
    if (configured) {
      return configured;
    }

    return null;
  }

  /**
   * Async helper that polls for remote host resolution during IDE startup.
   */
  public async waitForRemoteHost(maxAttempts = 10, delayMs = 500): Promise<string | null> {
    for (let i = 0; i < maxAttempts; i++) {
      const host = this.detectRemoteHost();
      if (host) {
        return host;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return null;
  }

  public getProxyHost(): string {
    const config = vscode.workspace.getConfiguration('antigravityRemoteProxy');
    if (!this.detectRemoteHost()) {
      return config.get<string>('localProxyHost', '127.0.0.1').trim() || '127.0.0.1';
    }
    return config.get<string>('proxyHost', '127.0.0.1').trim() || '127.0.0.1';
  }

  public getProxyPort(): number {
    const config = vscode.workspace.getConfiguration('antigravityRemoteProxy');
    if (!this.detectRemoteHost()) {
      const localPort = config.get<number>('localProxyPort', 7897);
      return typeof localPort === 'number' && localPort > 0 && localPort <= 65535 ? localPort : 7897;
    }
    const port = config.get<number>('proxyPort', 7897);
    return typeof port === 'number' && port > 0 && port <= 65535 ? port : 7897;
  }

  public isRemoteDirectProxy(host = this.getProxyHost()): boolean {
    return Boolean(this.detectRemoteHost()) && !TunnelManager.isLoopbackHost(host);
  }

  /**
   * Returns the actual active proxy endpoint inside the current environment
   * (takes dynamic SSH tunnel port shifting into account).
   */
  public getEffectiveRemoteEndpoint(): EffectiveEndpoint {
    const configuredHost = this.getProxyHost();
    const configuredPort = this.getProxyPort();
    const remoteHost = this.detectRemoteHost();

    if (!remoteHost) {
      return {
        host: configuredHost,
        port: configuredPort,
        isTunnel: false,
        isDirectRemote: false,
        localPort: configuredPort,
        shifted: false
      };
    }

    if (!TunnelManager.isLoopbackHost(configuredHost)) {
      return {
        host: configuredHost,
        port: configuredPort,
        isTunnel: false,
        isDirectRemote: true,
        localPort: configuredPort,
        shifted: false
      };
    }

    const bindPort = this.tunnelManager.getRemoteBindPort();
    const activePort = bindPort || configuredPort;
    return {
      host: '127.0.0.1',
      port: activePort,
      isTunnel: true,
      isDirectRemote: false,
      localPort: configuredPort,
      shifted: bindPort !== null && bindPort !== configuredPort
    };
  }

  public isEnabled(): boolean {
    return this.cachedEnabledState;
  }

  /**
   * Sync enabled state from remote container.
   */
  public async syncStatusFromRemote(): Promise<boolean> {
    const host = this.detectRemoteHost();
    if (!host) {
      return this.cachedEnabledState;
    }

    try {
      const checkCmd = `[ -f "$HOME/.antigravity-ide-server/proxy.disabled" ] && echo "DISABLED" || echo "ENABLED"`;
      const res = await SshBridge.execRemote(host, checkCmd, 4000);
      this.cachedEnabledState = !res.stdout.includes('DISABLED');
    } catch {
      // Keep cached state on error
    }

    return this.cachedEnabledState;
  }

  public async restartLocalAgy(): Promise<void> {
    if (process.platform === 'win32') {
      const { exec } = require('child_process');
      exec('taskkill /IM agy.exe /F', () => {});
    }
  }

  private async writeRemoteProxyConf(remoteHost: string, effectiveHost: string, effectivePort: number): Promise<void> {
    const safeHost = effectiveHost.replace(/'/g, '');
    const remoteCmd = `mkdir -p "$HOME/.antigravity-ide-server" && printf 'PROXY_HOST="%s"\\nPROXY_PORT="%s"\\n' '${safeHost}' '${effectivePort}' > "$HOME/.antigravity-ide-server/proxy.conf"`;
    await SshBridge.execRemote(remoteHost, remoteCmd, 4000);
  }

  public async enable(): Promise<void> {
    const host = this.detectRemoteHost();
    const port = this.getProxyPort();
    const proxyHost = this.getProxyHost();

    try {
      if (host) {
        // --- Remote Container / Workstation Branch ---
        let effectiveHost = proxyHost;
        let effectivePort = port;

        if (TunnelManager.isLoopbackHost(proxyHost)) {
          const tunnelRes = await this.tunnelManager.startTunnelWithFallback(host, port, port);
          effectiveHost = '127.0.0.1';
          effectivePort = tunnelRes.remotePort;
        } else {
          // Direct remote proxy (e.g. 192.168.1.100:7890) does not need SSH reverse tunnel
          this.tunnelManager.stopTunnel();
        }

        await SshBridge.execRemote(host, 'rm -f "$HOME/.antigravity-ide-server/proxy.disabled"', 4000);
        await this.writeRemoteProxyConf(host, effectiveHost, effectivePort);

        const isDeployed = await this.deployer.isDeployed(host);
        if (!isDeployed) {
          await this.deployer.deploy(host, effectiveHost, effectivePort);
        }
        await this.restartAgy(host);
      } else {
        // --- Local Windows Branch ---
        const httpConfig = vscode.workspace.getConfiguration('http');
        await httpConfig.update('proxy', `http://${proxyHost}:${port}`, vscode.ConfigurationTarget.Global);
        await this.restartLocalAgy();
      }

      this.cachedEnabledState = true;
    } catch (err: any) {
      vscode.window.showErrorMessage(`开启代理失败: ${err.message}`);
    }
  }

  public async disable(): Promise<void> {
    const host = this.detectRemoteHost();

    try {
      if (host) {
        // --- Remote Container / Workstation Branch ---
        const cmd = 'mkdir -p "$HOME/.antigravity-ide-server" && touch "$HOME/.antigravity-ide-server/proxy.disabled"';
        await SshBridge.execRemote(host, cmd, 4000);
        this.tunnelManager.stopTunnel();
        await this.restartAgy(host);
      } else {
        // --- Local Windows Branch ---
        const httpConfig = vscode.workspace.getConfiguration('http');
        await httpConfig.update('proxy', undefined, vscode.ConfigurationTarget.Global);
        await this.restartLocalAgy();
      }

      this.cachedEnabledState = false;
    } catch (err: any) {
      vscode.window.showErrorMessage(`关闭代理失败: ${err.message}`);
    }
  }

  public async toggle(): Promise<boolean> {
    if (this.isEnabled()) {
      await this.disable();
      return false;
    } else {
      await this.enable();
      return true;
    }
  }

  public async saveConfig(host: string, port: number): Promise<void> {
    const trimmedHost = (host || '127.0.0.1').trim();
    const portNum = Number(port) || 7897;

    const config = vscode.workspace.getConfiguration('antigravityRemoteProxy');
    const remoteHost = this.detectRemoteHost();

    if (remoteHost) {
      // Save remote proxy configuration without overwriting local Windows proxy settings
      await config.update('proxyHost', trimmedHost, vscode.ConfigurationTarget.Global);
      await config.update('proxyPort', portNum, vscode.ConfigurationTarget.Global);

      let effectiveHost = trimmedHost;
      let effectivePort = portNum;

      if (this.isEnabled()) {
        if (TunnelManager.isLoopbackHost(trimmedHost)) {
          // Force new tunnel allocation if host/local port changed
          this.tunnelManager.stopTunnel();
          const tunnelRes = await this.tunnelManager.startTunnelWithFallback(remoteHost, portNum, portNum);
          effectiveHost = '127.0.0.1';
          effectivePort = tunnelRes.remotePort;
        } else {
          this.tunnelManager.stopTunnel();
        }
      }

      await this.writeRemoteProxyConf(remoteHost, effectiveHost, effectivePort);

      const isDeployed = await this.deployer.isDeployed(remoteHost);
      if (!isDeployed) {
        await this.deployer.deploy(remoteHost, effectiveHost, effectivePort);
      }

      if (this.isEnabled()) {
        await this.restartAgy(remoteHost);
      }
    } else {
      // Save local Windows proxy configuration separately
      await config.update('localProxyHost', trimmedHost, vscode.ConfigurationTarget.Global);
      await config.update('localProxyPort', portNum, vscode.ConfigurationTarget.Global);

      if (this.isEnabled()) {
        const httpConfig = vscode.workspace.getConfiguration('http');
        await httpConfig.update('proxy', `http://${trimmedHost}:${portNum}`, vscode.ConfigurationTarget.Global);
        await this.restartLocalAgy();
      }
    }
  }

  public async restoreRemote(): Promise<boolean> {
    const host = this.detectRemoteHost();
    this.tunnelManager.stopTunnel();

    if (!host) {
      try {
        const httpConfig = vscode.workspace.getConfiguration('http');
        await httpConfig.update('proxy', undefined, vscode.ConfigurationTarget.Global);
        await this.restartLocalAgy();
      } catch {
        // Ignore
      }
      this.cachedEnabledState = false;
      return true;
    }

    const success = await this.deployer.restore(host);
    this.cachedEnabledState = false;
    return success;
  }

  public async restartAgy(targetHost?: string): Promise<void> {
    const host = targetHost || this.detectRemoteHost();
    if (!host) {
      return;
    }

    const cmd = 'for p in $(pidof agy agy.real 2>/dev/null); do kill -9 "$p" 2>/dev/null || true; done';
    await SshBridge.execRemote(host, cmd, 4000);
  }

  /**
   * Check if proxy port is listening. Runs INSIDE remote container if host is available.
   */
  public async checkPort(port: number, host = '127.0.0.1', timeout = 1500): Promise<boolean> {
    const remoteHost = this.detectRemoteHost();
    if (remoteHost) {
      const probeCmd = `if command -v nc >/dev/null 2>&1; then nc -w 1 -z "${host}" "${port}" 2>/dev/null && echo "OPEN" || echo "CLOSED"; else timeout 1 bash -c "cat < /dev/null > /dev/tcp/${host}/${port}" 2>/dev/null && echo "OPEN" || echo "CLOSED"; fi`;
      const res = await SshBridge.execRemote(remoteHost, probeCmd, timeout + 1000);
      return res.stdout.includes('OPEN');
    }

    // Local fallback
    return new Promise((resolve) => {
      const socket = new net.Socket();
      socket.setTimeout(timeout);

      socket.on('connect', () => {
        socket.destroy();
        resolve(true);
      });

      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });

      socket.on('error', () => {
        socket.destroy();
        resolve(false);
      });

      socket.connect(port, host);
    });
  }

  public dispose(): void {
    this.tunnelManager.dispose();
  }
}
