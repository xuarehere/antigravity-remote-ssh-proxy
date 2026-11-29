import * as vscode from 'vscode';
import { exec } from 'child_process';
import { ProxyController } from './proxyController';
import { SshBridge } from './sshBridge';
import { TunnelManager } from './tunnelManager';

export interface DiagnosticStep {
  name: string;
  status: 'pending' | 'success' | 'warning' | 'error';
  latencyMs?: number;
  message: string;
  detail?: string;
}

export interface DiagnosticReport {
  timestamp: string;
  proxyHost: string;
  proxyPort: number;
  isEnabled: boolean;
  tunnelReachable: boolean;
  steps: DiagnosticStep[];
  overallStatus: 'success' | 'warning' | 'error';
  summary: string;
}

const UNSUPPORTED_COUNTRIES = new Set(['CN', 'HK', 'MO', 'RU', 'BY', 'CU', 'IR', 'KP', 'SY']);

export class DiagnosticsRunner {
  private controller: ProxyController;
  private outputChannel: vscode.OutputChannel;

  constructor(controller: ProxyController) {
    this.controller = controller;
    this.outputChannel = vscode.window.createOutputChannel('Antigravity Proxy Diagnostics');
  }

  public async testConnection(host?: string, port?: number): Promise<DiagnosticReport> {
    const requestedHost = (host || this.controller.getProxyHost() || '127.0.0.1').trim();
    const requestedPort = Number(port) || this.controller.getProxyPort() || 7897;
    const isEnabled = this.controller.isEnabled();
    const remoteHost = this.controller.detectRemoteHost();
    const isRemote = Boolean(remoteHost);

    // Resolve actual probe endpoint inside container/workstation (handles auto-shifted tunnel port)
    let probeHost = requestedHost;
    let probePort = requestedPort;
    let portLabel = '';
    const tunnelMgr = this.controller.getTunnelManager();

    if (!isRemote) {
      portLabel = `本地代理端口 (${probeHost}:${probePort})`;
    } else if (TunnelManager.isLoopbackHost(requestedHost)) {
      const activeBindPort = tunnelMgr.getRemoteBindPort();
      if (tunnelMgr.isTunnelActive() && tunnelMgr.getLocalTargetPort() === requestedPort && activeBindPort) {
        probeHost = '127.0.0.1';
        probePort = activeBindPort;
        portLabel = activeBindPort !== requestedPort
          ? `SSH 反向隧道端口 (127.0.0.1:${activeBindPort} -> 本机 ${requestedPort})`
          : `SSH 反向隧道端口 (127.0.0.1:${activeBindPort})`;
      } else {
        portLabel = `SSH 反向隧道端口 (${probeHost}:${probePort})`;
      }
    } else {
      portLabel = `远端直连代理端口 (${probeHost}:${probePort})`;
    }

    const steps: DiagnosticStep[] = [];
    let tunnelReachable = false;

    // Step 1: Test proxy port TCP handshake
    const tunnelStart = Date.now();
    try {
      tunnelReachable = await this.controller.checkPort(probePort, probeHost, 2000);
      const tunnelLatency = Date.now() - tunnelStart;

      if (tunnelReachable) {
        const isUnownedLoopback = isRemote && TunnelManager.isLoopbackHost(probeHost) && !tunnelMgr.isTunnelActive();
        if (isUnownedLoopback && isEnabled) {
          steps.push({
            name: portLabel,
            status: 'warning',
            latencyMs: tunnelLatency,
            message: `端口开放 (耗时 ${tunnelLatency}ms)，但非当前插件托管隧道，可能被其他会话占用；请点击保存以重新分配空闲隧道端口。`
          });
        } else {
          steps.push({
            name: portLabel,
            status: 'success',
            latencyMs: tunnelLatency,
            message: `连通正常 (TCP 握手耗时 ${tunnelLatency}ms)`
          });
        }
      } else {
        steps.push({
          name: portLabel,
          status: 'error',
          latencyMs: tunnelLatency,
          message: isRemote
            ? TunnelManager.isLoopbackHost(requestedHost)
              ? `无法建立 TCP 握手！请确认本机代理软件已启动，并开启插件代理或重新保存配置。`
              : `无法连接远端代理 ${probeHost}:${probePort}！请确认远程服务器 Clash/代理软件正在监听且允许局域网/回环接入。`
            : `无法建立 TCP 握手！请检查本地代理工具（如 Clash / v2ray）是否启动并监听 ${probePort} 端口。`
        });
      }
    } catch (err: any) {
      steps.push({
        name: portLabel,
        status: 'error',
        message: `检测异常: ${err.message}`
      });
    }

    const proxyArg = tunnelReachable ? `--noproxy "" -x http://${probeHost}:${probePort}` : '--noproxy "*"';

    // Step 2: Exit IP & GeoIP country check
    const geoStep = await this.probeGeoIp(remoteHost, proxyArg);
    steps.push(geoStep);

    // Step 3: Google Gemini eligibility check (200 vs 204/403 silent geo-block)
    const geminiStep = await this.probeUrl(
      remoteHost,
      'Google Gemini 地区准入实测 (gemini.google.com/app)',
      'https://gemini.google.com/app',
      proxyArg,
      true
    );
    steps.push(geminiStep);

    // Step 4: CloudCode AI backend API check
    const cloudCodeStep = await this.probeCloudCodeApi(remoteHost, proxyArg);
    steps.push(cloudCodeStep);

    // Step 5: OAuth2 token endpoint
    const oauthStep = await this.probeUrl(
      remoteHost,
      'Google 账号令牌认证接口 (oauth2.googleapis.com/token)',
      'https://oauth2.googleapis.com/token',
      proxyArg,
      false
    );
    steps.push(oauthStep);

    // Compute overall status honestly without false positives
    let overallStatus: 'success' | 'warning' | 'error' = 'success';
    let summary = '🎉 代理出口地区合规，Google Gemini 与 Antigravity 核心接口全部畅通！';

    const hasError = steps.some((s) => s.status === 'error');
    const hasWarning = steps.some((s) => s.status === 'warning');

    if (!tunnelReachable) {
      overallStatus = 'error';
      summary = `❌ 代理入口端口不可达 (${probeHost}:${probePort})，请检查本地或远端代理软件状态。`;
    } else if (geoStep.status === 'error' || geminiStep.status === 'error') {
      overallStatus = 'error';
      summary = '❌ 当前代理出口 IP 被 Google AI 判定为不支持地区（会导致 HTTP 400 User location is not supported）！请切换至干净的日本/新加坡/美国节点或改用本机代理隧道。';
    } else if (hasError) {
      overallStatus = 'error';
      summary = '❌ 部分 Google AI 核心接口不可达，请检查代理规则与节点状态。';
    } else if (hasWarning) {
      overallStatus = 'warning';
      summary = '⚠️ 代理连通但延迟偏高或存在警告，可能导致部分请求超时，建议优选低延迟节点。';
    }

    return {
      timestamp: new Date().toLocaleTimeString(),
      proxyHost: probeHost,
      proxyPort: probePort,
      isEnabled,
      tunnelReachable,
      steps,
      overallStatus,
      summary
    };
  }

  private async execCurl(remoteHost: string | null, curlCmd: string, timeoutMs = 9000): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    if (remoteHost) {
      return SshBridge.execRemote(remoteHost, curlCmd, timeoutMs);
    }

    return new Promise((resolve) => {
      exec(curlCmd, { timeout: timeoutMs }, (error, stdout, stderr) => {
        resolve({
          exitCode: error ? (typeof (error as any).code === 'number' ? (error as any).code : 1) : 0,
          stdout: stdout || '',
          stderr: stderr || (error ? error.message : '')
        });
      });
    });
  }

  private async probeGeoIp(remoteHost: string | null, proxyArg: string): Promise<DiagnosticStep> {
    const name = '真实出口 IP 与归属地检测 (ip-api.com)';
    const startTime = Date.now();
    const curlExe = remoteHost ? 'curl' : 'curl.exe';
    const cmd = `${curlExe} ${proxyArg} -s -m 6 "http://ip-api.com/json/"`;

    const res = await this.execCurl(remoteHost, cmd, 8000);
    const latency = Date.now() - startTime;

    try {
      const jsonMatch = res.stdout.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return {
          name,
          status: 'warning',
          latencyMs: latency,
          message: `未能解析出口 IP (${latency}ms): ${(res.stderr || res.stdout).trim().slice(0, 80) || '空响应'}`
        };
      }
      const data = JSON.parse(jsonMatch[0]);
      const ip = data.query || 'unknown';
      const cc = (data.countryCode || '').toUpperCase();
      const country = data.country || cc || 'Unknown';
      const city = data.city ? `${data.city}, ` : '';
      const isp = data.isp || data.org || '';

      if (UNSUPPORTED_COUNTRIES.has(cc)) {
        return {
          name,
          status: 'error',
          latencyMs: latency,
          message: `出口 IP: ${ip} (${cc} - ${city}${country} | ${isp}) — ❌ 不支持的地区！请切换节点。`
        };
      }

      return {
        name,
        status: latency > 2800 ? 'warning' : 'success',
        latencyMs: latency,
        message: `出口 IP: ${ip} (${cc} - ${city}${country} | ${isp}, 耗时 ${latency}ms)`
      };
    } catch (err: any) {
      return {
        name,
        status: 'warning',
        latencyMs: latency,
        message: `出口 IP 查询异常 (${latency}ms): ${err.message}`
      };
    }
  }

  private async probeCloudCodeApi(remoteHost: string | null, proxyArg: string): Promise<DiagnosticStep> {
    const name = 'Antigravity AI 核心接口 (daily-cloudcode-pa.googleapis.com)';
    const startTime = Date.now();
    const curlExe = remoteHost ? 'curl' : 'curl.exe';
    const cmd = `${curlExe} ${proxyArg} -s -i -m 8 -X POST -H "Content-Type: application/json" -d "{}" "https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist"`;

    const res = await this.execCurl(remoteHost, cmd, 10000);
    const latency = Date.now() - startTime;

    if (res.exitCode !== 0 && !res.stdout.includes('HTTP/')) {
      const errMsg = res.stderr.trim() || `Exit code ${res.exitCode}`;
      return {
        name,
        status: 'error',
        latencyMs: latency,
        message: `请求失败 (${latency}ms): ${errMsg.slice(0, 100)}`
      };
    }

    const bodyLower = res.stdout.toLowerCase();
    if (bodyLower.includes('location is not supported') || bodyLower.includes('location_not_eligible')) {
      return {
        name,
        status: 'error',
        latencyMs: latency,
        message: `返回地区限制错误 (User location is not supported)，请切换至受支持的代理节点！`
      };
    }

    const realStatus = this.extractDownstreamStatusLine(res.stdout);
    if (realStatus.includes('401') || realStatus.includes('200')) {
      if (latency > 2800) {
        return {
          name,
          status: 'warning',
          latencyMs: latency,
          message: `接口可达但延迟偏高 (${realStatus}, 耗时 ${latency}ms > 2.8s，可能触发内置超时)`
        };
      }
      return {
        name,
        status: 'success',
        latencyMs: latency,
        message: `访问正常 (${realStatus}, 耗时 ${latency}ms)`
      };
    }

    if (realStatus.includes('403')) {
      return {
        name,
        status: 'error',
        latencyMs: latency,
        message: `返回 403 Forbidden（节点受限，请更换节点）`
      };
    }

    return {
      name,
      status: 'warning',
      latencyMs: latency,
      message: `返回状态: ${realStatus || '未知'} (耗时 ${latency}ms)`
    };
  }

  private async probeUrl(
    remoteHost: string | null,
    name: string,
    url: string,
    proxyArg: string,
    strictGeminiEligibility = false
  ): Promise<DiagnosticStep> {
    const startTime = Date.now();
    const curlExe = remoteHost ? 'curl' : 'curl.exe';
    const curlCmd = `${curlExe} ${proxyArg} -sI -m 7 "${url}"`;

    const res = await this.execCurl(remoteHost, curlCmd, 9000);
    const latency = Date.now() - startTime;

    if (res.exitCode !== 0 && !res.stdout.includes('HTTP/')) {
      const errMsg = res.stderr.trim() || `Exit code ${res.exitCode}`;
      return {
        name,
        status: 'error',
        latencyMs: latency,
        message: `请求失败 (${latency}ms): ${errMsg.slice(0, 100)}`
      };
    }

    return this.evaluateCurlOutput(name, res.stdout, latency, strictGeminiEligibility);
  }

  /**
   * Extract the real downstream server HTTP status line, ignoring the proxy's CONNECT handshake line.
   */
  private extractDownstreamStatusLine(stdout: string): string {
    const lines = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^HTTP\/[\d.]+/i.test(l) && !/200\s+Connection\s+established/i.test(l));
    return lines[lines.length - 1] || '';
  }

  private evaluateCurlOutput(
    name: string,
    stdout: string,
    latency: number,
    strictGeminiEligibility: boolean
  ): DiagnosticStep {
    const realStatus = this.extractDownstreamStatusLine(stdout);

    if (!realStatus) {
      return {
        name,
        status: 'error',
        latencyMs: latency,
        message: `仅完成代理握手但下游 Google 服务器无响应 (${latency}ms)`
      };
    }

    if (strictGeminiEligibility) {
      if (/\b(200|301|302)\b/.test(realStatus)) {
        return {
          name,
          status: latency > 2800 ? 'warning' : 'success',
          latencyMs: latency,
          message:
            latency > 2800
              ? `地区准入通过但延迟偏高 (${realStatus}, 耗时 ${latency}ms)`
              : `地区准入通过 (${realStatus}, 耗时 ${latency}ms)`
        };
      }
      if (/\b(204|403)\b/.test(realStatus)) {
        return {
          name,
          status: 'error',
          latencyMs: latency,
          message: `❌ 节点被 Google Gemini 拒访 (${realStatus}，将导致 User location is not supported)！请切换日本 AWS/新加坡节点，或改用本机 Clash 隧道。`
        };
      }
    }

    if (/\b(200|204|301|302|401|404|405)\b/.test(realStatus)) {
      return {
        name,
        status: latency > 2800 ? 'warning' : 'success',
        latencyMs: latency,
        message:
          latency > 2800
            ? `访问正常但延迟偏高 (${realStatus}, 耗时 ${latency}ms)`
            : `访问正常 (${realStatus}, 耗时 ${latency}ms)`
      };
    }

    if (realStatus.includes('403')) {
      return {
        name,
        status: 'error',
        latencyMs: latency,
        message: `返回 403 Forbidden（受地域限制阻止，请切换支持 Google AI 的代理节点）`
      };
    }

    return {
      name,
      status: 'warning',
      latencyMs: latency,
      message: `返回状态异常: ${realStatus} (耗时 ${latency}ms)`
    };
  }

  public async run(): Promise<void> {
    this.outputChannel.clear();
    this.outputChannel.show(true);
    this.outputChannel.appendLine('========================================');
    this.outputChannel.appendLine('Antigravity Proxy 网络连通性诊断报告');
    this.outputChannel.appendLine('========================================');

    const report = await this.testConnection();
    const envDesc = this.controller.detectRemoteHost() || 'Windows 本机';
    const eff = this.controller.getEffectiveRemoteEndpoint();
    this.outputChannel.appendLine(`运行环境: ${envDesc}`);
    this.outputChannel.appendLine(`测试时间: ${report.timestamp}`);
    this.outputChannel.appendLine(
      `生效代理: ${report.proxyHost}:${report.proxyPort}${eff.shifted ? ` (自动避让映射 -> 本机 ${eff.localPort})` : ''}`
    );
    this.outputChannel.appendLine(`代理模式: ${report.isEnabled ? '已开启 (ON)' : '纯直连 (OFF)'}`);
    this.outputChannel.appendLine('');

    for (const step of report.steps) {
      const icon = step.status === 'success' ? '✓' : step.status === 'warning' ? '⚠' : '✗';
      this.outputChannel.appendLine(`[${icon}] ${step.name}`);
      this.outputChannel.appendLine(`    状态: ${step.message}`);
    }

    this.outputChannel.appendLine('');
    this.outputChannel.appendLine(`诊断总结: ${report.summary}`);
    this.outputChannel.appendLine('========================================');
  }
}
