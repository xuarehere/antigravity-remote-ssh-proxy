"use strict";var W=Object.create;var O=Object.defineProperty;var z=Object.getOwnPropertyDescriptor;var j=Object.getOwnPropertyNames;var q=Object.getPrototypeOf,K=Object.prototype.hasOwnProperty;var V=(d,t)=>{for(var o in t)O(d,o,{get:t[o],enumerable:!0})},_=(d,t,o,e)=>{if(t&&typeof t=="object"||typeof t=="function")for(let s of j(t))!K.call(d,s)&&s!==o&&O(d,s,{get:()=>t[s],enumerable:!(e=z(t,s))||e.enumerable});return d};var P=(d,t,o)=>(o=d!=null?W(q(d)):{},_(t||!d||!d.__esModule?O(o,"default",{value:d,enumerable:!0}):o,d)),J=d=>_(O({},"__esModule",{value:!0}),d);var et={};V(et,{activate:()=>Z,deactivate:()=>tt});module.exports=J(et);var u=P(require("vscode"));var L=P(require("net")),m=P(require("vscode"));var S=require("child_process"),D=P(require("os"));var A=require("child_process"),h=class{static execRemote(t,o,e=1e4){return new Promise(s=>{let n=(t||"").trim();if(!n){s({stdout:"",stderr:"No remote host specified",exitCode:-1});return}let i=["-n","-o","BatchMode=yes","-o","ConnectTimeout=5",...n.split(/\s+/).filter(Boolean),o];(0,A.execFile)("ssh",i,{timeout:e,windowsHide:!0},(r,c,l)=>{let p=r?typeof r.code=="number"?r.code:1:0;s({stdout:c||"",stderr:l||(r?r.message:""),exitCode:p})})})}static async isHostReachable(t){let o=await this.execRemote(t,"echo SSH_OK",4e3);return o.exitCode===0&&o.stdout.includes("SSH_OK")}};var b=class{tunnelProcess=null;currentHost=null;remoteBindPort=null;localTargetPort=7897;static isLoopbackHost(t){let o=(t||"").trim().toLowerCase();return o==="127.0.0.1"||o==="localhost"||o==="::1"||o==="[::1]"}isTunnelActive(){return this.tunnelProcess!==null&&!this.tunnelProcess.killed&&this.tunnelProcess.exitCode===null}getActiveHost(){return this.currentHost}getRemoteBindPort(){return this.isTunnelActive()?this.remoteBindPort:null}getLocalTargetPort(){return this.localTargetPort}async findAvailableRemotePort(t,o){let e=[o,17897,17898,17899,17900,17901,17902,17903,17904,17905].filter((n,a,i)=>i.indexOf(n)===a),s=`if command -v python3 >/dev/null 2>&1; then python3 -c "
import socket
for p in [${e.join(",")}]:
    s = socket.socket()
    s.settimeout(0.4)
    try:
        if s.connect_ex(('127.0.0.1', p)) != 0:
            print(f'FREE_PORT:{p}')
            break
    finally:
        s.close()
"; else for p in ${e.join(" ")}; do if ! timeout 1 bash -c "cat < /dev/null > /dev/tcp/127.0.0.1/$p" 2>/dev/null; then echo "FREE_PORT:$p"; break; fi; done; fi`;try{let a=(await h.execRemote(t,s,6e3)).stdout.match(/FREE_PORT:(\d+)/);if(a)return Number(a[1])}catch{}return o}async startTunnel(t,o=7897,e=7897){return(await this.startTunnelWithFallback(t,o,e)).active}async startTunnelWithFallback(t,o=7897,e=7897){let s=(t||"").trim();if(!s)return{active:!1,remotePort:o,shifted:!1};if(this.isTunnelActive()&&this.currentHost===s&&this.localTargetPort===e&&this.remoteBindPort!==null)return{active:!0,remotePort:this.remoteBindPort,shifted:this.remoteBindPort!==o};this.stopTunnel();let n=await this.findAvailableRemotePort(s,o),a=n===o?[o,17897,17898,17899]:[n,17898,17899,17900];for(let i of a.filter((r,c,l)=>l.indexOf(r)===c)){if(await this.trySpawnTunnel(s,i,e))return{active:!0,remotePort:i,shifted:i!==o};this.stopTunnel()}return{active:!1,remotePort:o,shifted:!1}}async trySpawnTunnel(t,o,e){this.currentHost=t,this.remoteBindPort=o,this.localTargetPort=e;try{let s=t.split(/\s+/).filter(Boolean),n=["-N","-o","BatchMode=yes","-o","ConnectTimeout=5","-o","ExitOnForwardFailure=no","-o","ServerAliveInterval=15","-o","ServerAliveCountMax=3","-R",`${o}:127.0.0.1:${e}`,...s],a=!1;this.tunnelProcess=(0,S.spawn)("ssh",n,{windowsHide:!0,stdio:["ignore","ignore","pipe"],detached:!1}),this.tunnelProcess.stderr?.on("data",c=>{let l=c.toString("utf8");(l.includes(`remote port forwarding failed for listen port ${o}`)||l.includes("Permission denied")||l.includes("Could not resolve hostname"))&&(a=!0)}),this.tunnelProcess.on("exit",()=>{this.tunnelProcess=null,this.remoteBindPort=null}),this.tunnelProcess.on("error",()=>{this.tunnelProcess=null,this.remoteBindPort=null});for(let c=0;c<10;c++)if(await new Promise(l=>setTimeout(l,200)),a||!this.isTunnelActive())return!1;let i=`timeout 1 bash -c "cat < /dev/null > /dev/tcp/127.0.0.1/${o}" 2>/dev/null && echo "PORT_OK"`;return(await h.execRemote(t,i,3500)).stdout.includes("PORT_OK")&&this.isTunnelActive()&&!a}catch{return this.tunnelProcess=null,this.remoteBindPort=null,!1}}stopTunnel(){if(this.tunnelProcess){try{D.platform()==="win32"&&this.tunnelProcess.pid?(0,S.exec)(`taskkill /PID ${this.tunnelProcess.pid} /F /T`,()=>{}):this.tunnelProcess.kill("SIGTERM")}catch{}this.tunnelProcess=null}this.remoteBindPort=null}dispose(){this.stopTunnel()}};var C=class{async isDeployed(t){return(await h.execRemote(t,'[ -f "$HOME/.gemini/bin/agy.real" ] && grep -q "wrapper-v2.4.0" "$HOME/.gemini/bin/agy" 2>/dev/null && echo "DEPLOYED"',5e3)).stdout.includes("DEPLOYED")}async deploy(t,o="127.0.0.1",e=7897){let s=`#!/bin/bash
# wrapper-v2.4.0
CONF_FILE="$HOME/.antigravity-ide-server/proxy.conf"
PROXY_HOST="${o}"
PROXY_PORT="${e}"
[ -f "$CONF_FILE" ] && source "$CONF_FILE"

DISABLED_FLAG="$HOME/.antigravity-ide-server/proxy.disabled"
if [ ! -f "$DISABLED_FLAG" ]; then
    export http_proxy="http://\${PROXY_HOST}:\${PROXY_PORT}"
    export https_proxy="http://\${PROXY_HOST}:\${PROXY_PORT}"
    export HTTP_PROXY="http://\${PROXY_HOST}:\${PROXY_PORT}"
    export HTTPS_PROXY="http://\${PROXY_HOST}:\${PROXY_PORT}"
    unset all_proxy ALL_PROXY
    export no_proxy="localhost,127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"
    export NO_PROXY="localhost,127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"
else
    unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY
fi
exec "$HOME/.gemini/bin/agy.real" "$@"
`,n=`#!/bin/bash
CONF_FILE="$HOME/.antigravity-ide-server/proxy.conf"
PROXY_HOST="${o}"
PROXY_PORT="${e}"
[ -f "$CONF_FILE" ] && source "$CONF_FILE"
DISABLED_FLAG="$HOME/.antigravity-ide-server/proxy.disabled"

check_port() {
    local host="$1"
    local port="$2"
    if command -v nc >/dev/null 2>&1; then
        nc -w 1 -z "$host" "$port" 2>/dev/null
    else
        timeout 1 bash -c "cat < /dev/null > /dev/tcp/$host/$port" 2>/dev/null
    fi
}

restart_agy() {
    for p in $(pidof agy agy.real 2>/dev/null); do
        kill -9 "$p" 2>/dev/null || true
    done
}

case "$1" in
    on|enable)
        rm -f "$DISABLED_FLAG"
        echo "[OK] Antigravity Proxy: ENABLED [ON]"
        restart_agy
        ;;
    off|disable)
        touch "$DISABLED_FLAG"
        echo "[OFF] Antigravity Proxy: DISABLED [OFF] (Pure Direct Connection)"
        restart_agy
        ;;
    toggle)
        if [ -f "$DISABLED_FLAG" ]; then
            exec "$0" on
        else
            exec "$0" off
        fi
        ;;
    status|"")
        if [ -f "$DISABLED_FLAG" ]; then
            echo "Status: [OFF / Direct Connection]"
        else
            echo "Status: [ON / Proxy Enabled: \${PROXY_HOST}:\${PROXY_PORT}]"
            if check_port "$PROXY_HOST" "$PROXY_PORT"; then
                echo "Tunnel: OK (Port $PROXY_PORT is reachable)"
            else
                echo "Tunnel: WARN (Port $PROXY_PORT is NOT reachable)"
            fi
        fi
        ;;
    test)
        echo "Testing connection from container to Google AI..."
        curl --noproxy '' -sI -m 5 -x "http://\${PROXY_HOST}:\${PROXY_PORT}" https://gemini.google.com/app
        ;;
    *)
        echo "Usage: $0 {on|off|toggle|status|test}"
        exit 1
        ;;
esac
`,a=Buffer.from(s,"utf8").toString("base64"),i=Buffer.from(n,"utf8").toString("base64"),r=`
mkdir -p "$HOME/.antigravity-ide-server/bin" "$HOME/.gemini/bin"

PROXY_HOST="${o}"
PROXY_PORT="${e}"
printf 'PROXY_HOST="%s"\\nPROXY_PORT="%s"\\n' "$PROXY_HOST" "$PROXY_PORT" > "$HOME/.antigravity-ide-server/proxy.conf"

TAR_URL="https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.6-6212266538958848/linux-x64/cli_linux_x64.tar.gz"

# 1. Check existing binary and backup to agy.real if not already done
if [ -f "$HOME/.gemini/bin/agy" ] && ! grep -q "agy.real" "$HOME/.gemini/bin/agy" 2>/dev/null; then
    mv -f "$HOME/.gemini/bin/agy" "$HOME/.gemini/bin/agy.real"
fi

# 2. If agy.real still doesn't exist, download via reverse proxy tunnel in seconds
if [ ! -f "$HOME/.gemini/bin/agy.real" ]; then
    echo "[DEPLOY] agy.real not found, accelerating download via proxy \${PROXY_HOST}:\${PROXY_PORT}..."
    TMP_DL="$HOME/.gemini/bin/agy.fast_download.tar.gz"
    if curl --noproxy '' -s -m 60 -x "http://\${PROXY_HOST}:\${PROXY_PORT}" -o "$TMP_DL" "$TAR_URL"; then
        tar -xzf "$TMP_DL" -C "$HOME/.gemini/bin/" 2>/dev/null || true
        if [ -f "$HOME/.gemini/bin/agy" ] && ! grep -q "agy.real" "$HOME/.gemini/bin/agy" 2>/dev/null; then
            mv -f "$HOME/.gemini/bin/agy" "$HOME/.gemini/bin/agy.real"
        fi
        rm -f "$TMP_DL"
        # Write valid version sidecar
        cat << 'VERSION_EOF' > "$HOME/.gemini/bin/agy.version.json"
{
  "schemaVersion": 1,
  "version": "1.5.6",
  "size": 279462288,
  "mtimeMs": 1794393639000,
  "ino": 0,
  "installedAt": 1794473588534,
  "sha512": "0c67824908caf9cc3156699802b8097f2fd02c4608ae9293c9aa7f17e1bcd342c4b9c2e158388253a37804ef6bd9c6b1d25cfaca3c07bbb7587378fc91839bb4",
  "releaseBaseUrl": "https://antigravity-cli-auto-updater-974169037036.us-central1.run.app"
}
VERSION_EOF
    fi
fi

# 3. Clean up any stalled lock or temporary partial downloads from official extension
rm -f "$HOME/.gemini/bin/.agy-install.lock"
rm -f "$HOME/.gemini/bin/agy.tmp."*

# 4. Write wrapper script with base64 decoding (100% immune to escaping issues)
echo "${a}" | base64 -d > "$HOME/.gemini/bin/agy"
chmod +x "$HOME/.gemini/bin/agy"
[ -f "$HOME/.gemini/bin/agy.real" ] && chmod +x "$HOME/.gemini/bin/agy.real"

# 5. Write CLI tool agy-proxy for remote manual use
echo "${i}" | base64 -d > "$HOME/.antigravity-ide-server/bin/agy-proxy"
chmod +x "$HOME/.antigravity-ide-server/bin/agy-proxy"

echo "DEPLOY_SUCCESS"
`;return(await h.execRemote(t,r,6e4)).stdout.includes("DEPLOY_SUCCESS")}async restore(t){return(await h.execRemote(t,`
if [ -f "$HOME/.gemini/bin/agy.real" ]; then
    rm -f "$HOME/.gemini/bin/agy"
    mv -f "$HOME/.gemini/bin/agy.real" "$HOME/.gemini/bin/agy"
    chmod +x "$HOME/.gemini/bin/agy"
fi
rm -f "$HOME/.antigravity-ide-server/bin/agy-proxy"
rm -f "$HOME/.antigravity-ide-server/proxy.conf"
rm -f "$HOME/.antigravity-ide-server/proxy.disabled"
for p in $(pidof agy agy.real 2>/dev/null); do
    kill -9 "$p" 2>/dev/null || true
done
echo "RESTORE_SUCCESS"
`,1e4)).stdout.includes("RESTORE_SUCCESS")}};var M=class d{tunnelManager;deployer;cachedEnabledState=!0;constructor(){this.tunnelManager=new b,this.deployer=new C}getTunnelManager(){return this.tunnelManager}getDeployer(){return this.deployer}static parseRemoteHostFromAuthority(t){if(!t||!t.startsWith("ssh-remote+"))return null;let o=t.substring(11);if(/^[0-9a-fA-F]+$/.test(o)&&o.length%2===0)try{let e=Buffer.from(o,"hex").toString("utf8");if(e.startsWith("{")&&e.endsWith("}")){let s=JSON.parse(e),n=(s.hostName||s.hostname||s.host||"").trim();if(n){let a=s.port?Number(s.port):void 0,i=s.user?String(s.user).trim():void 0;if(a&&a!==22){let r=i?`${i}@${n}`:n;return`-p ${a} ${r}`}return i?`${i}@${n}`:n}}}catch{}try{let e=decodeURIComponent(o).trim();if(e)return e}catch{}return o.trim()||null}detectRemoteHost(){if(m.env.remoteName!=="ssh-remote")return null;let t=m.workspace.workspaceFolders;if(t&&t.length>0)for(let a of t){let i=d.parseRemoteHostFromAuthority(a.uri.authority);if(i)return i}let o=m.window.activeTextEditor?.document.uri;if(o&&o.authority){let a=d.parseRemoteHostFromAuthority(o.authority);if(a)return a}let e=m.workspace.workspaceFile;if(e&&e.authority){let a=d.parseRemoteHostFromAuthority(e.authority);if(a)return a}for(let a of m.window.tabGroups.all)for(let i of a.tabs){let r=i.input?.uri;if(r&&r.authority){let c=d.parseRemoteHostFromAuthority(r.authority);if(c)return c}}let n=m.workspace.getConfiguration("antigravityRemoteProxy").get("remoteHost","").trim();return n||null}async waitForRemoteHost(t=10,o=500){for(let e=0;e<t;e++){let s=this.detectRemoteHost();if(s)return s;await new Promise(n=>setTimeout(n,o))}return null}getProxyHost(){let t=m.workspace.getConfiguration("antigravityRemoteProxy");return this.detectRemoteHost()?t.get("proxyHost","127.0.0.1").trim()||"127.0.0.1":t.get("localProxyHost","127.0.0.1").trim()||"127.0.0.1"}getProxyPort(){let t=m.workspace.getConfiguration("antigravityRemoteProxy");if(!this.detectRemoteHost()){let e=t.get("localProxyPort",7897);return typeof e=="number"&&e>0&&e<=65535?e:7897}let o=t.get("proxyPort",7897);return typeof o=="number"&&o>0&&o<=65535?o:7897}isRemoteDirectProxy(t=this.getProxyHost()){return!!this.detectRemoteHost()&&!b.isLoopbackHost(t)}getEffectiveRemoteEndpoint(){let t=this.getProxyHost(),o=this.getProxyPort();if(!this.detectRemoteHost())return{host:t,port:o,isTunnel:!1,isDirectRemote:!1,localPort:o,shifted:!1};if(!b.isLoopbackHost(t))return{host:t,port:o,isTunnel:!1,isDirectRemote:!0,localPort:o,shifted:!1};let s=this.tunnelManager.getRemoteBindPort();return{host:"127.0.0.1",port:s||o,isTunnel:!0,isDirectRemote:!1,localPort:o,shifted:s!==null&&s!==o}}isEnabled(){return this.cachedEnabledState}async syncStatusFromRemote(){let t=this.detectRemoteHost();if(!t)return this.cachedEnabledState;try{let e=await h.execRemote(t,'[ -f "$HOME/.antigravity-ide-server/proxy.disabled" ] && echo "DISABLED" || echo "ENABLED"',4e3);this.cachedEnabledState=!e.stdout.includes("DISABLED")}catch{}return this.cachedEnabledState}async restartLocalAgy(){if(process.platform==="win32"){let{exec:t}=require("child_process");t("taskkill /IM agy.exe /F",()=>{})}}async writeRemoteProxyConf(t,o,e){let n=`mkdir -p "$HOME/.antigravity-ide-server" && printf 'PROXY_HOST="%s"\\nPROXY_PORT="%s"\\n' '${o.replace(/'/g,"")}' '${e}' > "$HOME/.antigravity-ide-server/proxy.conf"`;await h.execRemote(t,n,4e3)}async enable(){let t=this.detectRemoteHost(),o=this.getProxyPort(),e=this.getProxyHost();try{if(t){let s=e,n=o;if(b.isLoopbackHost(e)){let i=await this.tunnelManager.startTunnelWithFallback(t,o,o);s="127.0.0.1",n=i.remotePort}else this.tunnelManager.stopTunnel();await h.execRemote(t,'rm -f "$HOME/.antigravity-ide-server/proxy.disabled"',4e3),await this.writeRemoteProxyConf(t,s,n),await this.deployer.isDeployed(t)||await this.deployer.deploy(t,s,n),await this.restartAgy(t)}else await m.workspace.getConfiguration("http").update("proxy",`http://${e}:${o}`,m.ConfigurationTarget.Global),await this.restartLocalAgy();this.cachedEnabledState=!0}catch(s){m.window.showErrorMessage(`\u5F00\u542F\u4EE3\u7406\u5931\u8D25: ${s.message}`)}}async disable(){let t=this.detectRemoteHost();try{t?(await h.execRemote(t,'mkdir -p "$HOME/.antigravity-ide-server" && touch "$HOME/.antigravity-ide-server/proxy.disabled"',4e3),this.tunnelManager.stopTunnel(),await this.restartAgy(t)):(await m.workspace.getConfiguration("http").update("proxy",void 0,m.ConfigurationTarget.Global),await this.restartLocalAgy()),this.cachedEnabledState=!1}catch(o){m.window.showErrorMessage(`\u5173\u95ED\u4EE3\u7406\u5931\u8D25: ${o.message}`)}}async toggle(){return this.isEnabled()?(await this.disable(),!1):(await this.enable(),!0)}async saveConfig(t,o){let e=(t||"127.0.0.1").trim(),s=Number(o)||7897,n=m.workspace.getConfiguration("antigravityRemoteProxy"),a=this.detectRemoteHost();if(a){await n.update("proxyHost",e,m.ConfigurationTarget.Global),await n.update("proxyPort",s,m.ConfigurationTarget.Global);let i=e,r=s;if(this.isEnabled())if(b.isLoopbackHost(e)){this.tunnelManager.stopTunnel();let l=await this.tunnelManager.startTunnelWithFallback(a,s,s);i="127.0.0.1",r=l.remotePort}else this.tunnelManager.stopTunnel();await this.writeRemoteProxyConf(a,i,r),await this.deployer.isDeployed(a)||await this.deployer.deploy(a,i,r),this.isEnabled()&&await this.restartAgy(a)}else await n.update("localProxyHost",e,m.ConfigurationTarget.Global),await n.update("localProxyPort",s,m.ConfigurationTarget.Global),this.isEnabled()&&(await m.workspace.getConfiguration("http").update("proxy",`http://${e}:${s}`,m.ConfigurationTarget.Global),await this.restartLocalAgy())}async restoreRemote(){let t=this.detectRemoteHost();if(this.tunnelManager.stopTunnel(),!t){try{await m.workspace.getConfiguration("http").update("proxy",void 0,m.ConfigurationTarget.Global),await this.restartLocalAgy()}catch{}return this.cachedEnabledState=!1,!0}let o=await this.deployer.restore(t);return this.cachedEnabledState=!1,o}async restartAgy(t){let o=t||this.detectRemoteHost();if(!o)return;await h.execRemote(o,'for p in $(pidof agy agy.real 2>/dev/null); do kill -9 "$p" 2>/dev/null || true; done',4e3)}async checkPort(t,o="127.0.0.1",e=1500){let s=this.detectRemoteHost();if(s){let n=`if command -v nc >/dev/null 2>&1; then nc -w 1 -z "${o}" "${t}" 2>/dev/null && echo "OPEN" || echo "CLOSED"; else timeout 1 bash -c "cat < /dev/null > /dev/tcp/${o}/${t}" 2>/dev/null && echo "OPEN" || echo "CLOSED"; fi`;return(await h.execRemote(s,n,e+1e3)).stdout.includes("OPEN")}return new Promise(n=>{let a=new L.Socket;a.setTimeout(e),a.on("connect",()=>{a.destroy(),n(!0)}),a.on("timeout",()=>{a.destroy(),n(!1)}),a.on("error",()=>{a.destroy(),n(!1)}),a.connect(t,o)})}dispose(){this.tunnelManager.dispose()}};var $=P(require("vscode")),B=class{statusBarItem;controller;updateTimer=null;constructor(t){this.controller=t,this.statusBarItem=$.window.createStatusBarItem($.StatusBarAlignment.Right,100),this.statusBarItem.command="antigravityRemoteProxy.menu"}init(t){t.subscriptions.push(this.statusBarItem),this.update(),this.statusBarItem.show(),this.updateTimer=setInterval(()=>{this.update()},5e3),t.subscriptions.push({dispose:()=>{this.updateTimer&&clearInterval(this.updateTimer)}})}async update(){let t=this.controller.isEnabled(),o=this.controller.detectRemoteHost(),e=this.controller.getEffectiveRemoteEndpoint(),s=o?"[\u8FDC\u7A0B]":"[\u672C\u673A]",n=o?`\u8FDC\u7A0B (${o})`:"Windows \u672C\u673A";if(!t){this.statusBarItem.text=`$(circle-slash) AI\u4EE3\u7406${s}: \u7EAF\u76F4\u8FDE`,this.statusBarItem.tooltip=`Antigravity \u4EE3\u7406: \u5DF2\u5173\u95ED (\u7EAF\u76F4\u8FDE\u6A21\u5F0F)
\u8FD0\u884C\u73AF\u5883: ${n}
\u70B9\u51FB\u6253\u5F00\u5FEB\u6377\u64CD\u4F5C\u83DC\u5355`,this.statusBarItem.backgroundColor=void 0;return}let a=await this.controller.checkPort(e.port,e.host),i=e.shifted?`${e.port}->${e.localPort}`:`${e.port}`,r=e.isDirectRemote?`\u8FDC\u7AEF\u76F4\u8FDE\u4EE3\u7406 ${e.host}:${e.port}`:e.shifted?`\u6297\u51B2\u7A81 SSH \u96A7\u9053 127.0.0.1:${e.port} -> \u672C\u673A ${e.localPort}`:`${e.host}:${e.port}`;a?(this.statusBarItem.text=`$(plug) AI\u4EE3\u7406${s}: \u5F00\u542F (${i})`,this.statusBarItem.tooltip=`Antigravity \u4EE3\u7406: \u5DF2\u5F00\u542F (${r})
\u8FD0\u884C\u73AF\u5883: ${n}
\u4EE3\u7406\u7AEF\u53E3\u72B6\u6001: \u2713 \u6B63\u5E38\u8FDE\u901A
\u70B9\u51FB\u6253\u5F00\u5FEB\u6377\u64CD\u4F5C\u83DC\u5355`,this.statusBarItem.backgroundColor=void 0):(this.statusBarItem.text=`$(warning) AI\u4EE3\u7406${s}: \u672A\u8FDE\u901A (${e.port})`,this.statusBarItem.tooltip=`Antigravity \u4EE3\u7406: \u5DF2\u5F00\u542F\uFF0C\u4F46 ${r} \u65E0\u6CD5\u8FDE\u901A\uFF01
\u8FD0\u884C\u73AF\u5883: ${n}
\u8BF7\u68C0\u67E5\u672C\u5730/\u8FDC\u7AEF\u4EE3\u7406\u8F6F\u4EF6\u6216 SSH \u8FDE\u63A5
\u70B9\u51FB\u6253\u5F00\u8BBE\u7F6E\u9762\u677F\u8FDB\u884C\u6D4B\u8BD5\u4E0E\u8BCA\u65AD`,this.statusBarItem.backgroundColor=new $.ThemeColor("statusBarItem.warningBackground"))}};var F=P(require("vscode")),N=require("child_process");var Q=new Set(["CN","HK","MO","RU","BY","CU","IR","KP","SY"]),I=class{controller;outputChannel;constructor(t){this.controller=t,this.outputChannel=F.window.createOutputChannel("Antigravity Proxy Diagnostics")}async testConnection(t,o){let e=(t||this.controller.getProxyHost()||"127.0.0.1").trim(),s=Number(o)||this.controller.getProxyPort()||7897,n=this.controller.isEnabled(),a=this.controller.detectRemoteHost(),i=!!a,r=e,c=s,l="",p=this.controller.getTunnelManager();if(!i)l=`\u672C\u5730\u4EE3\u7406\u7AEF\u53E3 (${r}:${c})`;else if(b.isLoopbackHost(e)){let y=p.getRemoteBindPort();p.isTunnelActive()&&p.getLocalTargetPort()===s&&y?(r="127.0.0.1",c=y,l=y!==s?`SSH \u53CD\u5411\u96A7\u9053\u7AEF\u53E3 (127.0.0.1:${y} -> \u672C\u673A ${s})`:`SSH \u53CD\u5411\u96A7\u9053\u7AEF\u53E3 (127.0.0.1:${y})`):l=`SSH \u53CD\u5411\u96A7\u9053\u7AEF\u53E3 (${r}:${c})`}else l=`\u8FDC\u7AEF\u76F4\u8FDE\u4EE3\u7406\u7AEF\u53E3 (${r}:${c})`;let g=[],f=!1,w=Date.now();try{f=await this.controller.checkPort(c,r,2e3);let y=Date.now()-w;f?i&&b.isLoopbackHost(r)&&!p.isTunnelActive()&&n?g.push({name:l,status:"warning",latencyMs:y,message:`\u7AEF\u53E3\u5F00\u653E (\u8017\u65F6 ${y}ms)\uFF0C\u4F46\u975E\u5F53\u524D\u63D2\u4EF6\u6258\u7BA1\u96A7\u9053\uFF0C\u53EF\u80FD\u88AB\u5176\u4ED6\u4F1A\u8BDD\u5360\u7528\uFF1B\u8BF7\u70B9\u51FB\u4FDD\u5B58\u4EE5\u91CD\u65B0\u5206\u914D\u7A7A\u95F2\u96A7\u9053\u7AEF\u53E3\u3002`}):g.push({name:l,status:"success",latencyMs:y,message:`\u8FDE\u901A\u6B63\u5E38 (TCP \u63E1\u624B\u8017\u65F6 ${y}ms)`}):g.push({name:l,status:"error",latencyMs:y,message:i?b.isLoopbackHost(e)?"\u65E0\u6CD5\u5EFA\u7ACB TCP \u63E1\u624B\uFF01\u8BF7\u786E\u8BA4\u672C\u673A\u4EE3\u7406\u8F6F\u4EF6\u5DF2\u542F\u52A8\uFF0C\u5E76\u5F00\u542F\u63D2\u4EF6\u4EE3\u7406\u6216\u91CD\u65B0\u4FDD\u5B58\u914D\u7F6E\u3002":`\u65E0\u6CD5\u8FDE\u63A5\u8FDC\u7AEF\u4EE3\u7406 ${r}:${c}\uFF01\u8BF7\u786E\u8BA4\u8FDC\u7A0B\u670D\u52A1\u5668 Clash/\u4EE3\u7406\u8F6F\u4EF6\u6B63\u5728\u76D1\u542C\u4E14\u5141\u8BB8\u5C40\u57DF\u7F51/\u56DE\u73AF\u63A5\u5165\u3002`:`\u65E0\u6CD5\u5EFA\u7ACB TCP \u63E1\u624B\uFF01\u8BF7\u68C0\u67E5\u672C\u5730\u4EE3\u7406\u5DE5\u5177\uFF08\u5982 Clash / v2ray\uFF09\u662F\u5426\u542F\u52A8\u5E76\u76D1\u542C ${c} \u7AEF\u53E3\u3002`})}catch(y){g.push({name:l,status:"error",message:`\u68C0\u6D4B\u5F02\u5E38: ${y.message}`})}let v=f?`--noproxy "" -x http://${r}:${c}`:'--noproxy "*"',H=await this.probeGeoIp(a,v);g.push(H);let k=await this.probeUrl(a,"Google Gemini \u5730\u533A\u51C6\u5165\u5B9E\u6D4B (gemini.google.com/app)","https://gemini.google.com/app",v,!0);g.push(k);let Y=await this.probeCloudCodeApi(a,v);g.push(Y);let X=await this.probeUrl(a,"Google \u8D26\u53F7\u4EE4\u724C\u8BA4\u8BC1\u63A5\u53E3 (oauth2.googleapis.com/token)","https://oauth2.googleapis.com/token",v,!1);g.push(X);let R="success",E="\u{1F389} \u4EE3\u7406\u51FA\u53E3\u5730\u533A\u5408\u89C4\uFF0CGoogle Gemini \u4E0E Antigravity \u6838\u5FC3\u63A5\u53E3\u5168\u90E8\u7545\u901A\uFF01",G=g.some(y=>y.status==="error"),U=g.some(y=>y.status==="warning");return f?H.status==="error"||k.status==="error"?(R="error",E="\u274C \u5F53\u524D\u4EE3\u7406\u51FA\u53E3 IP \u88AB Google AI \u5224\u5B9A\u4E3A\u4E0D\u652F\u6301\u5730\u533A\uFF08\u4F1A\u5BFC\u81F4 HTTP 400 User location is not supported\uFF09\uFF01\u8BF7\u5207\u6362\u81F3\u5E72\u51C0\u7684\u65E5\u672C/\u65B0\u52A0\u5761/\u7F8E\u56FD\u8282\u70B9\u6216\u6539\u7528\u672C\u673A\u4EE3\u7406\u96A7\u9053\u3002"):G?(R="error",E="\u274C \u90E8\u5206 Google AI \u6838\u5FC3\u63A5\u53E3\u4E0D\u53EF\u8FBE\uFF0C\u8BF7\u68C0\u67E5\u4EE3\u7406\u89C4\u5219\u4E0E\u8282\u70B9\u72B6\u6001\u3002"):U&&(R="warning",E="\u26A0\uFE0F \u4EE3\u7406\u8FDE\u901A\u4F46\u5EF6\u8FDF\u504F\u9AD8\u6216\u5B58\u5728\u8B66\u544A\uFF0C\u53EF\u80FD\u5BFC\u81F4\u90E8\u5206\u8BF7\u6C42\u8D85\u65F6\uFF0C\u5EFA\u8BAE\u4F18\u9009\u4F4E\u5EF6\u8FDF\u8282\u70B9\u3002"):(R="error",E=`\u274C \u4EE3\u7406\u5165\u53E3\u7AEF\u53E3\u4E0D\u53EF\u8FBE (${r}:${c})\uFF0C\u8BF7\u68C0\u67E5\u672C\u5730\u6216\u8FDC\u7AEF\u4EE3\u7406\u8F6F\u4EF6\u72B6\u6001\u3002`),{timestamp:new Date().toLocaleTimeString(),proxyHost:r,proxyPort:c,isEnabled:n,tunnelReachable:f,steps:g,overallStatus:R,summary:E}}async execCurl(t,o,e=9e3){return t?h.execRemote(t,o,e):new Promise(s=>{(0,N.exec)(o,{timeout:e},(n,a,i)=>{s({exitCode:n?typeof n.code=="number"?n.code:1:0,stdout:a||"",stderr:i||(n?n.message:"")})})})}async probeGeoIp(t,o){let e="\u771F\u5B9E\u51FA\u53E3 IP \u4E0E\u5F52\u5C5E\u5730\u68C0\u6D4B (ip-api.com)",s=Date.now(),a=`${t?"curl":"curl.exe"} ${o} -s -m 6 "http://ip-api.com/json/"`,i=await this.execCurl(t,a,8e3),r=Date.now()-s;try{let c=i.stdout.match(/\{[\s\S]*\}/);if(!c)return{name:e,status:"warning",latencyMs:r,message:`\u672A\u80FD\u89E3\u6790\u51FA\u53E3 IP (${r}ms): ${(i.stderr||i.stdout).trim().slice(0,80)||"\u7A7A\u54CD\u5E94"}`};let l=JSON.parse(c[0]),p=l.query||"unknown",g=(l.countryCode||"").toUpperCase(),f=l.country||g||"Unknown",w=l.city?`${l.city}, `:"",v=l.isp||l.org||"";return Q.has(g)?{name:e,status:"error",latencyMs:r,message:`\u51FA\u53E3 IP: ${p} (${g} - ${w}${f} | ${v}) \u2014 \u274C \u4E0D\u652F\u6301\u7684\u5730\u533A\uFF01\u8BF7\u5207\u6362\u8282\u70B9\u3002`}:{name:e,status:r>2800?"warning":"success",latencyMs:r,message:`\u51FA\u53E3 IP: ${p} (${g} - ${w}${f} | ${v}, \u8017\u65F6 ${r}ms)`}}catch(c){return{name:e,status:"warning",latencyMs:r,message:`\u51FA\u53E3 IP \u67E5\u8BE2\u5F02\u5E38 (${r}ms): ${c.message}`}}}async probeCloudCodeApi(t,o){let e="Antigravity AI \u6838\u5FC3\u63A5\u53E3 (daily-cloudcode-pa.googleapis.com)",s=Date.now(),a=`${t?"curl":"curl.exe"} ${o} -s -i -m 8 -X POST -H "Content-Type: application/json" -d "{}" "https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist"`,i=await this.execCurl(t,a,1e4),r=Date.now()-s;if(i.exitCode!==0&&!i.stdout.includes("HTTP/")){let p=i.stderr.trim()||`Exit code ${i.exitCode}`;return{name:e,status:"error",latencyMs:r,message:`\u8BF7\u6C42\u5931\u8D25 (${r}ms): ${p.slice(0,100)}`}}let c=i.stdout.toLowerCase();if(c.includes("location is not supported")||c.includes("location_not_eligible"))return{name:e,status:"error",latencyMs:r,message:"\u8FD4\u56DE\u5730\u533A\u9650\u5236\u9519\u8BEF (User location is not supported)\uFF0C\u8BF7\u5207\u6362\u81F3\u53D7\u652F\u6301\u7684\u4EE3\u7406\u8282\u70B9\uFF01"};let l=this.extractDownstreamStatusLine(i.stdout);return l.includes("401")||l.includes("200")?r>2800?{name:e,status:"warning",latencyMs:r,message:`\u63A5\u53E3\u53EF\u8FBE\u4F46\u5EF6\u8FDF\u504F\u9AD8 (${l}, \u8017\u65F6 ${r}ms > 2.8s\uFF0C\u53EF\u80FD\u89E6\u53D1\u5185\u7F6E\u8D85\u65F6)`}:{name:e,status:"success",latencyMs:r,message:`\u8BBF\u95EE\u6B63\u5E38 (${l}, \u8017\u65F6 ${r}ms)`}:l.includes("403")?{name:e,status:"error",latencyMs:r,message:"\u8FD4\u56DE 403 Forbidden\uFF08\u8282\u70B9\u53D7\u9650\uFF0C\u8BF7\u66F4\u6362\u8282\u70B9\uFF09"}:{name:e,status:"warning",latencyMs:r,message:`\u8FD4\u56DE\u72B6\u6001: ${l||"\u672A\u77E5"} (\u8017\u65F6 ${r}ms)`}}async probeUrl(t,o,e,s,n=!1){let a=Date.now(),r=`${t?"curl":"curl.exe"} ${s} -sI -m 7 "${e}"`,c=await this.execCurl(t,r,9e3),l=Date.now()-a;if(c.exitCode!==0&&!c.stdout.includes("HTTP/")){let p=c.stderr.trim()||`Exit code ${c.exitCode}`;return{name:o,status:"error",latencyMs:l,message:`\u8BF7\u6C42\u5931\u8D25 (${l}ms): ${p.slice(0,100)}`}}return this.evaluateCurlOutput(o,c.stdout,l,n)}extractDownstreamStatusLine(t){let o=t.split(/\r?\n/).map(e=>e.trim()).filter(e=>/^HTTP\/[\d.]+/i.test(e)&&!/200\s+Connection\s+established/i.test(e));return o[o.length-1]||""}evaluateCurlOutput(t,o,e,s){let n=this.extractDownstreamStatusLine(o);if(!n)return{name:t,status:"error",latencyMs:e,message:`\u4EC5\u5B8C\u6210\u4EE3\u7406\u63E1\u624B\u4F46\u4E0B\u6E38 Google \u670D\u52A1\u5668\u65E0\u54CD\u5E94 (${e}ms)`};if(s){if(/\b(200|301|302)\b/.test(n))return{name:t,status:e>2800?"warning":"success",latencyMs:e,message:e>2800?`\u5730\u533A\u51C6\u5165\u901A\u8FC7\u4F46\u5EF6\u8FDF\u504F\u9AD8 (${n}, \u8017\u65F6 ${e}ms)`:`\u5730\u533A\u51C6\u5165\u901A\u8FC7 (${n}, \u8017\u65F6 ${e}ms)`};if(/\b(204|403)\b/.test(n))return{name:t,status:"error",latencyMs:e,message:`\u274C \u8282\u70B9\u88AB Google Gemini \u62D2\u8BBF (${n}\uFF0C\u5C06\u5BFC\u81F4 User location is not supported)\uFF01\u8BF7\u5207\u6362\u65E5\u672C AWS/\u65B0\u52A0\u5761\u8282\u70B9\uFF0C\u6216\u6539\u7528\u672C\u673A Clash \u96A7\u9053\u3002`}}return/\b(200|204|301|302|401|404|405)\b/.test(n)?{name:t,status:e>2800?"warning":"success",latencyMs:e,message:e>2800?`\u8BBF\u95EE\u6B63\u5E38\u4F46\u5EF6\u8FDF\u504F\u9AD8 (${n}, \u8017\u65F6 ${e}ms)`:`\u8BBF\u95EE\u6B63\u5E38 (${n}, \u8017\u65F6 ${e}ms)`}:n.includes("403")?{name:t,status:"error",latencyMs:e,message:"\u8FD4\u56DE 403 Forbidden\uFF08\u53D7\u5730\u57DF\u9650\u5236\u963B\u6B62\uFF0C\u8BF7\u5207\u6362\u652F\u6301 Google AI \u7684\u4EE3\u7406\u8282\u70B9\uFF09"}:{name:t,status:"warning",latencyMs:e,message:`\u8FD4\u56DE\u72B6\u6001\u5F02\u5E38: ${n} (\u8017\u65F6 ${e}ms)`}}async run(){this.outputChannel.clear(),this.outputChannel.show(!0),this.outputChannel.appendLine("========================================"),this.outputChannel.appendLine("Antigravity Proxy \u7F51\u7EDC\u8FDE\u901A\u6027\u8BCA\u65AD\u62A5\u544A"),this.outputChannel.appendLine("========================================");let t=await this.testConnection(),o=this.controller.detectRemoteHost()||"Windows \u672C\u673A",e=this.controller.getEffectiveRemoteEndpoint();this.outputChannel.appendLine(`\u8FD0\u884C\u73AF\u5883: ${o}`),this.outputChannel.appendLine(`\u6D4B\u8BD5\u65F6\u95F4: ${t.timestamp}`),this.outputChannel.appendLine(`\u751F\u6548\u4EE3\u7406: ${t.proxyHost}:${t.proxyPort}${e.shifted?` (\u81EA\u52A8\u907F\u8BA9\u6620\u5C04 -> \u672C\u673A ${e.localPort})`:""}`),this.outputChannel.appendLine(`\u4EE3\u7406\u6A21\u5F0F: ${t.isEnabled?"\u5DF2\u5F00\u542F (ON)":"\u7EAF\u76F4\u8FDE (OFF)"}`),this.outputChannel.appendLine("");for(let s of t.steps){let n=s.status==="success"?"\u2713":s.status==="warning"?"\u26A0":"\u2717";this.outputChannel.appendLine(`[${n}] ${s.name}`),this.outputChannel.appendLine(`    \u72B6\u6001: ${s.message}`)}this.outputChannel.appendLine(""),this.outputChannel.appendLine(`\u8BCA\u65AD\u603B\u7ED3: ${t.summary}`),this.outputChannel.appendLine("========================================")}};var x=P(require("vscode")),T=class d{static currentPanel;_panel;_disposables=[];_controller;_diagnostics;static createOrShow(t,o,e){let s=x.window.activeTextEditor?x.window.activeTextEditor.viewColumn:void 0;if(d.currentPanel){d.currentPanel._panel.reveal(s),d.currentPanel.refresh();return}let n=x.window.createWebviewPanel("antigravityRemoteProxySettings","Antigravity \u4EE3\u7406\u8BBE\u7F6E",s||x.ViewColumn.One,{enableScripts:!0,retainContextWhenHidden:!0,localResourceRoots:[t]});d.currentPanel=new d(n,o,e)}constructor(t,o,e){this._panel=t,this._controller=o,this._diagnostics=e,this._update(),this._panel.onDidDispose(()=>this.dispose(),null,this._disposables),this._panel.webview.onDidReceiveMessage(async s=>{switch(s.command){case"save":{let n=(s.host||"127.0.0.1").trim(),a=parseInt(s.port,10)||7897;await this._controller.saveConfig(n,a);let i=this._controller.getEffectiveRemoteEndpoint(),r=i.shifted?`${i.host}:${i.port} (\u81EA\u52A8\u907F\u8BA9\u51B2\u7A81\u7AEF\u53E3 -> \u672C\u673A ${i.localPort})`:`${i.host}:${i.port}`;x.window.showInformationMessage(`Antigravity \u4EE3\u7406\u914D\u7F6E\u5DF2\u4FDD\u5B58\uFF01\u751F\u6548\u901A\u9053: ${r}\uFF0CAI \u670D\u52A1\u5DF2\u79D2\u7EA7\u91CD\u8F7D\u3002`),this.postMessage({type:"saveResult",success:!0,message:`\u914D\u7F6E\u5DF2\u6210\u529F\u4FDD\u5B58\uFF01\u5F53\u524D\u751F\u6548\u901A\u9053: ${r}`});break}case"toggle":{let n=await this._controller.toggle();this.postMessage({type:"statusUpdate",isEnabled:n});break}case"testConnection":{let n=(s.host||this._controller.getProxyHost()||"127.0.0.1").trim(),a=parseInt(s.port,10)||this._controller.getProxyPort()||7897;this.postMessage({type:"testStarted"});try{let i=await this._diagnostics.testConnection(n,a);this.postMessage({type:"testResult",report:i})}catch(i){this.postMessage({type:"testError",error:i.message})}break}case"restoreRemote":{await this._controller.restoreRemote()?(x.window.showInformationMessage("\u8FDC\u7A0B\u73AF\u5883\u5DF2 100% \u5F7B\u5E95\u590D\u539F\u4E3A\u539F\u751F\u521D\u59CB\u72B6\u6001\uFF01"),this.postMessage({type:"restoreResult",success:!0,message:"\u8FDC\u7A0B\u73AF\u5883\u5DF2\u5F7B\u5E95\u590D\u539F\u4E3A\u521D\u59CB\u539F\u751F\u72B6\u6001\uFF0C\u6240\u6709\u4EE3\u7406\u5305\u88C5\u4E0E\u7EC4\u4EF6\u5DF2\u5B8C\u5168\u6E05\u9664\u3002"})):this.postMessage({type:"restoreResult",success:!1,message:"\u590D\u539F\u8FDC\u7A0B\u73AF\u5883\u5931\u8D25\uFF0C\u8BF7\u67E5\u770B\u65E5\u5FD7\u3002"});break}case"refresh":{this.refresh();break}}},null,this._disposables)}refresh(){let t=this._controller.isEnabled(),o=this._controller.getProxyHost(),e=this._controller.getProxyPort();this.postMessage({type:"initialData",isEnabled:t,proxyHost:o,proxyPort:e})}postMessage(t){this._panel.webview.postMessage(t)}dispose(){for(d.currentPanel=void 0,this._panel.dispose();this._disposables.length;){let t=this._disposables.pop();t&&t.dispose()}}_update(){this._panel.webview.html=this._getHtmlForWebview()}_getHtmlForWebview(){let t=this._controller.isEnabled(),o=this._controller.getProxyHost(),e=this._controller.getProxyPort(),s=this._controller.detectRemoteHost(),n=!!s,a=this._controller.getEffectiveRemoteEndpoint(),i=n?a.isDirectRemote?`\u8FDC\u7AEF\u76F4\u8FDE\u4EE3\u7406 (${a.host}:${a.port}\uFF0C\u514D\u5EFA\u96A7\u9053)`:a.shifted?`\u6297\u51B2\u7A81 SSH \u96A7\u9053 (\u8FDC\u7AEF 127.0.0.1:${a.port} -> \u672C\u673A 127.0.0.1:${a.localPort})`:`SSH \u53CD\u5411\u96A7\u9053 (\u8FDC\u7AEF 127.0.0.1:${a.port} -> \u672C\u673A 127.0.0.1:${a.localPort})`:`\u672C\u673A\u76F4\u8FDE\u4EE3\u7406 (${a.host}:${a.port})`,r=s?`\u8FDC\u7A0B\u4E3B\u673A (${s})`:"Windows \u672C\u673A (\u72EC\u7ACB\u9694\u79BB\u914D\u7F6E)";return`<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Antigravity \u4EE3\u7406\u8BBE\u7F6E\u4E0E\u8BCA\u65AD</title>
  <style>
    :root {
      --bg: var(--vscode-editor-background, #1e1e1e);
      --fg: var(--vscode-editor-foreground, #cccccc);
      --card-bg: var(--vscode-editorWidget-background, #252526);
      --border: var(--vscode-widget-border, #3c3c3c);
      --input-bg: var(--vscode-input-background, #3c3c3c);
      --input-fg: var(--vscode-input-foreground, #ffffff);
      --input-border: var(--vscode-input-border, #555555);
      --btn-bg: var(--vscode-button-background, #007acc);
      --btn-fg: var(--vscode-button-foreground, #ffffff);
      --btn-hover: var(--vscode-button-hoverBackground, #0062a3);
      --btn-secondary-bg: var(--vscode-button-secondaryBackground, #3a3d41);
      --btn-secondary-fg: var(--vscode-button-secondaryForeground, #ffffff);
      --success: #4ec9b0;
      --warning: #cca700;
      --error: #f14c4c;
      --font-mono: var(--vscode-editor-font-family, Consolas, 'Courier New', monospace);
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background-color: var(--bg);
      color: var(--fg);
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      font-size: var(--vscode-font-size, 13px);
      padding: 24px;
      line-height: 1.5;
    }

    .container {
      max-width: 680px;
      margin: 0 auto;
    }

    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--border);
      padding-bottom: 16px;
      margin-bottom: 24px;
    }

    .header-title {
      font-size: 18px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .header-badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 12px;
      font-size: 11px;
      font-weight: normal;
    }

    .badge-on {
      background-color: rgba(78, 201, 176, 0.2);
      color: var(--success);
      border: 1px solid var(--success);
    }

    .badge-off {
      background-color: rgba(204, 167, 0, 0.2);
      color: var(--warning);
      border: 1px solid var(--warning);
    }

    .card {
      background-color: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 20px;
      margin-bottom: 20px;
    }

    .card-title {
      font-size: 14px;
      font-weight: 600;
      margin-bottom: 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .form-group {
      margin-bottom: 16px;
    }

    .form-group label {
      display: block;
      margin-bottom: 6px;
      font-weight: 500;
      font-size: 12px;
      color: var(--fg);
      opacity: 0.9;
    }

    .form-row {
      display: flex;
      gap: 16px;
    }

    .form-col {
      flex: 1;
    }

    input[type="text"], input[type="number"] {
      width: 100%;
      background-color: var(--input-bg);
      color: var(--input-fg);
      border: 1px solid var(--input-border);
      padding: 8px 10px;
      border-radius: 4px;
      font-family: var(--font-mono);
      font-size: 13px;
      outline: none;
      transition: border-color 0.2s;
    }

    input[type="text"]:focus, input[type="number"]:focus {
      border-color: var(--btn-bg);
    }

    .field-hint {
      font-size: 11px;
      opacity: 0.7;
      margin-top: 4px;
    }

    .btn-group {
      display: flex;
      gap: 10px;
      margin-top: 18px;
    }

    button {
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 500;
      padding: 8px 16px;
      border-radius: 4px;
      border: none;
      transition: background-color 0.15s, opacity 0.15s;
    }

    button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .btn-primary {
      background-color: var(--btn-bg);
      color: var(--btn-fg);
    }

    .btn-primary:hover:not(:disabled) {
      background-color: var(--btn-hover);
    }

    .btn-secondary {
      background-color: var(--btn-secondary-bg);
      color: var(--btn-secondary-fg);
    }

    .btn-secondary:hover:not(:disabled) {
      opacity: 0.9;
    }

    .btn-test {
      background-color: #2e7d32;
      color: #ffffff;
    }

    .btn-test:hover:not(:disabled) {
      background-color: #256628;
    }

    .status-msg {
      margin-top: 12px;
      padding: 10px 14px;
      border-radius: 4px;
      font-size: 12px;
      display: none;
    }

    .status-msg.show {
      display: block;
    }

    .status-msg.success {
      background-color: rgba(78, 201, 176, 0.15);
      border: 1px solid var(--success);
      color: var(--success);
    }

    .status-msg.error {
      background-color: rgba(241, 76, 76, 0.15);
      border: 1px solid var(--error);
      color: var(--error);
    }

    /* Diagnostics styling */
    .diag-results {
      margin-top: 16px;
      display: none;
    }

    .diag-results.show {
      display: block;
    }

    .diag-item {
      background-color: var(--input-bg);
      border-left: 3px solid var(--border);
      padding: 10px 14px;
      border-radius: 0 4px 4px 0;
      margin-bottom: 8px;
    }

    .diag-item.success {
      border-left-color: var(--success);
    }

    .diag-item.error {
      border-left-color: var(--error);
    }

    .diag-item.warning {
      border-left-color: var(--warning);
    }

    .diag-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
    }

    .diag-name {
      font-weight: 600;
      font-size: 12px;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .diag-badge {
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 10px;
      font-family: var(--font-mono);
    }

    .diag-badge.pass {
      background-color: rgba(78, 201, 176, 0.2);
      color: var(--success);
    }

    .diag-badge.fail {
      background-color: rgba(241, 76, 76, 0.2);
      color: var(--error);
    }

    .diag-badge.warn {
      background-color: rgba(204, 167, 0, 0.2);
      color: var(--warning);
    }

    .diag-msg {
      font-size: 11px;
      opacity: 0.85;
      font-family: var(--font-mono);
    }

    .diag-summary {
      margin-top: 12px;
      padding: 12px;
      border-radius: 4px;
      font-weight: 500;
      font-size: 13px;
      text-align: center;
    }

    .diag-summary.success {
      background-color: rgba(78, 201, 176, 0.15);
      border: 1px solid var(--success);
      color: var(--success);
    }

    .diag-summary.warning {
      background-color: rgba(204, 167, 0, 0.15);
      border: 1px solid var(--warning);
      color: var(--warning);
    }

    .diag-summary.error {
      background-color: rgba(241, 76, 76, 0.15);
      border: 1px solid var(--error);
      color: var(--error);
    }

    .spinner {
      border: 2px solid rgba(255, 255, 255, 0.3);
      border-radius: 50%;
      border-top: 2px solid #ffffff;
      width: 14px;
      height: 14px;
      animation: spin 0.8s linear infinite;
      display: inline-block;
    }

    @keyframes spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <div class="header-title">
          <span>\u26A1 Antigravity \u4EE3\u7406\u4E0E\u7F51\u7EDC\u4E2D\u5FC3</span>
          <span id="headerStatusBadge" class="header-badge ${t?"badge-on":"badge-off"}">
            ${t?"\u25CF \u4EE3\u7406\u6A21\u5F0F\u5DF2\u5F00\u542F":"\u25CB \u7EAF\u76F4\u8FDE\u6A21\u5F0F"}
          </span>
        </div>
        <div style="margin-top: 6px; font-size: 11px; opacity: 0.85; font-family: var(--font-mono);">
          <div>${n?"\u{1F310}":"\u{1F4BB}"} \u5F53\u524D\u73AF\u5883: <strong>${r}</strong></div>
          <div style="margin-top: 2px; opacity: 0.85;">\u{1F50C} \u5F53\u524D\u901A\u9053: <strong>${i}</strong></div>
        </div>
      </div>
      <div>
        <button id="toggleBtn" class="btn-secondary" onclick="toggleProxy()">
          ${t?"\u5207\u6362\u4E3A\u7EAF\u76F4\u8FDE (OFF)":"\u5207\u6362\u4E3A\u4EE3\u7406\u6A21\u5F0F (ON)"}
        </button>
      </div>
    </div>

    <!-- Configuration Form -->
    <div class="card">
      <div class="card-title">
        <span>\u2699\uFE0F \u4EE3\u7406\u53C2\u6570\u914D\u7F6E</span>
        <span style="font-size: 11px; font-weight: normal; opacity: 0.7;">\u5373\u6539\u5373\u5B58\uFF0C\u79D2\u7EA7\u70ED\u751F\u6548</span>
      </div>

      <div class="form-row">
        <div class="form-col">
          <div class="form-group">
            <label for="proxyHost">\u4EE3\u7406\u4E3B\u673A (Proxy Host)</label>
            <input type="text" id="proxyHost" value="${o}" placeholder="127.0.0.1" />
            <div class="field-hint">${n?"\u672C\u673A\u53CD\u5411\u96A7\u9053\u8BF7\u586B 127.0.0.1\uFF1B\u82E5\u8D70\u8FDC\u7AEF\u670D\u52A1\u5668\u81EA\u6709\u4EE3\u7406\u8BF7\u586B\u5176 IP":"\u672C\u5730\u4EE3\u7406\u5DE5\u5177\u76D1\u542C\u7684\u4E3B\u673A\u5730\u5740 (\u901A\u5E38\u4E3A 127.0.0.1)"}</div>
          </div>
        </div>
        <div class="form-col">
          <div class="form-group">
            <label for="proxyPort">\u4EE3\u7406\u7AEF\u53E3 (Proxy Port)</label>
            <input type="number" id="proxyPort" value="${e}" placeholder="7897" min="1" max="65535" />
            <div class="field-hint">${n?"\u672C\u673A\u4EE3\u7406\u7AEF\u53E3\u6216\u8FDC\u7AEF\u670D\u52A1\u5668\u4EE3\u7406\u7AEF\u53E3 (\u5982 7897 / 7890)":"\u672C\u5730\u4EE3\u7406\u5DE5\u5177\u76D1\u542C\u7684\u7AEF\u53E3 (\u5982 7897)"}</div>
          </div>
        </div>
      </div>

      <div class="btn-group">
        <button id="saveBtn" class="btn-primary" onclick="saveSettings()">
          <span>\u{1F4BE} \u4FDD\u5B58\u914D\u7F6E (Save)</span>
        </button>
        <button class="btn-secondary" onclick="resetDefaults()">
          <span>\u{1F504} \u6062\u590D\u9ED8\u8BA4\u503C</span>
        </button>
      </div>

      <div id="saveStatusMsg" class="status-msg"></div>
    </div>

    <!-- Diagnostics / Connection Test -->
    <div class="card">
      <div class="card-title">
        <span>${n?"\u{1F50D} \u8FDC\u7AEF\u771F\u5B9E\u51FA\u53E3\u4E0E\u5730\u533A\u51C6\u5165\u6D4B\u8BD5 (Remote Test)":"\u{1F50D} \u672C\u673A\u7F51\u7EDC\u8FDE\u901A\u6027\u4E0E\u5730\u533A\u51C6\u5165\u6D4B\u8BD5 (Local Test)"}</span>
        <span style="font-size: 11px; font-weight: normal; opacity: 0.7;">SSH \u96A7\u9053\u3001Google AI\u3001OAuth \u8BA4\u8BC1</span>
      </div>

      <p style="font-size: 12px; opacity: 0.8; margin-bottom: 14px;">
        ${n?"\u70B9\u51FB\u6D4B\u8BD5\u6309\u94AE\uFF0C\u5C06\u5728<strong>\u8FDC\u7A0B\u73AF\u5883\u5185\u90E8</strong>\u771F\u5B9E\u7A7F\u900F\u68C0\u6D4B\u4EE3\u7406\u7AEF\u53E3\u3001\u51FA\u53E3 IP \u5F52\u5C5E\u5730\u3001<strong>Google Gemini \u5730\u533A\u51C6\u5165 (200/204)</strong> \u4E0E Antigravity \u6838\u5FC3\u63A5\u53E3\u72B6\u6001\u3002":"\u70B9\u51FB\u6D4B\u8BD5\u6309\u94AE\uFF0C\u5C06\u9488\u5BF9<strong>\u672C\u673A\u73AF\u5883</strong>\u771F\u5B9E\u68C0\u6D4B\u4EE3\u7406\u7AEF\u53E3\u3001\u51FA\u53E3 IP \u5F52\u5C5E\u5730\u3001<strong>Google Gemini \u5730\u533A\u51C6\u5165 (200/204)</strong> \u4E0E Antigravity \u6838\u5FC3\u63A5\u53E3\u72B6\u6001\u3002"}
      </p>

      <div class="btn-group">
        <button id="testBtn" class="btn-test" onclick="runConnectionTest()">
          <span id="testBtnText">\u{1F680} \u5F00\u59CB\u8FDE\u63A5\u6D4B\u8BD5 (Test Connection)</span>
        </button>
      </div>

      <div id="diagResults" class="diag-results">
        <div id="diagItems"></div>
        <div id="diagSummary" class="diag-summary"></div>
      </div>
    </div>

    <!-- Environment Restore Card -->
    <div class="card">
      <div class="card-title">
        <span>\u{1F6E1}\uFE0F \u8FDC\u7A0B\u73AF\u5883\u65E0\u635F\u4E0E\u590D\u539F</span>
        <span style="font-size: 11px; font-weight: normal; opacity: 0.7;">100% \u7269\u7406\u9694\u79BB \xB7 \u96F6\u6B8B\u7559\u4FDD\u8BC1</span>
      </div>

      <p style="font-size: 12px; opacity: 0.8; margin-bottom: 14px;">
        \u672C\u63D2\u4EF6\u7EDD\u4E0D\u4FEE\u6539\u4EFB\u4F55\u672C\u5730 SSH \u914D\u7F6E\u6587\u4EF6\uFF0C\u4E5F\u7EDD\u4E0D\u6C61\u67D3\u8FDC\u7A0B\u7CFB\u7EDF\u7684 bashrc \u6216\u7CFB\u7EDF\u5168\u5C40\u6587\u4EF6\u3002\u82E5\u60A8\u5E0C\u671B\u5F7B\u5E95\u6E05\u9664\u8FDC\u7AEF\u6240\u6709\u4EE3\u7406\u5305\u88C5\u5668\u5E76\u4F7F\u8FDC\u7AEF\u5B8C\u5168\u6062\u590D\u81F3\u672A\u5B89\u88C5\u63D2\u4EF6\u7684\u521D\u59CB\u72B6\u6001\uFF0C\u53EF\u70B9\u51FB\u4E0B\u65B9\u6309\u94AE\u3002
      </p>

      <div class="btn-group">
        <button id="restoreBtn" class="btn-secondary" style="color: #f14c4c; border: 1px solid #f14c4c;" onclick="restoreRemoteEnvironment()">
          <span>\u{1F504} \u4E00\u952E\u5F7B\u5E95\u590D\u539F\u8FDC\u7A0B\u73AF\u5883 (Clean Restore)</span>
        </button>
      </div>

      <div id="restoreStatusMsg" class="status-msg"></div>
    </div>
  </div>

  <script>
    const vscode = acquireVsCodeApi();

    let currentEnabled = ${t};

    function saveSettings() {
      const hostInput = document.getElementById('proxyHost');
      const portInput = document.getElementById('proxyPort');
      const saveBtn = document.getElementById('saveBtn');

      const host = hostInput.value.trim() || '127.0.0.1';
      const port = parseInt(portInput.value.trim(), 10) || 7897;

      saveBtn.disabled = true;
      saveBtn.innerHTML = '<span class="spinner"></span> \u4FDD\u5B58\u4E2D...';

      vscode.postMessage({
        command: 'save',
        host: host,
        port: port
      });
    }

    function resetDefaults() {
      document.getElementById('proxyHost').value = '127.0.0.1';
      document.getElementById('proxyPort').value = '7897';
    }

    function toggleProxy() {
      vscode.postMessage({
        command: 'toggle'
      });
    }

    function runConnectionTest() {
      const host = document.getElementById('proxyHost').value.trim() || '127.0.0.1';
      const port = parseInt(document.getElementById('proxyPort').value.trim(), 10) || 7897;

      const testBtn = document.getElementById('testBtn');
      const testBtnText = document.getElementById('testBtnText');
      const diagResults = document.getElementById('diagResults');

      testBtn.disabled = true;
      testBtnText.innerHTML = '<span class="spinner"></span> \u6B63\u5728\u6D4B\u8BD5\u4E2D\uFF0C\u8BF7\u7A0D\u5019...';

      vscode.postMessage({
        command: 'testConnection',
        host: host,
        port: port
      });
    }

    function restoreRemoteEnvironment() {
      const restoreBtn = document.getElementById('restoreBtn');
      restoreBtn.disabled = true;
      restoreBtn.innerHTML = '<span class="spinner"></span> \u6B63\u5728\u590D\u539F\u8FDC\u7AEF\u73AF\u5883...';

      vscode.postMessage({
        command: 'restoreRemote'
      });
    }

    window.addEventListener('message', (event) => {
      const msg = event.data;

      switch (msg.type) {
        case 'initialData': {
          if (msg.proxyHost) document.getElementById('proxyHost').value = msg.proxyHost;
          if (msg.proxyPort) document.getElementById('proxyPort').value = msg.proxyPort;
          updateStatusUI(msg.isEnabled);
          break;
        }

        case 'saveResult': {
          const saveBtn = document.getElementById('saveBtn');
          saveBtn.disabled = false;
          saveBtn.innerHTML = '<span>\u{1F4BE} \u4FDD\u5B58\u914D\u7F6E (Save)</span>';

          const msgEl = document.getElementById('saveStatusMsg');
          msgEl.className = 'status-msg show ' + (msg.success ? 'success' : 'error');
          msgEl.innerText = msg.message;

          setTimeout(() => {
            msgEl.className = 'status-msg';
          }, 4000);
          break;
        }

        case 'statusUpdate': {
          updateStatusUI(msg.isEnabled);
          break;
        }

        case 'testResult': {
          const testBtn = document.getElementById('testBtn');
          const testBtnText = document.getElementById('testBtnText');
          testBtn.disabled = false;
          testBtnText.innerHTML = '<span>\u{1F680} \u91CD\u65B0\u6D4B\u8BD5 (Test Again)</span>';

          renderDiagnosticReport(msg.report);
          break;
        }

        case 'testError': {
          const testBtn = document.getElementById('testBtn');
          const testBtnText = document.getElementById('testBtnText');
          testBtn.disabled = false;
          testBtnText.innerHTML = '<span>\u{1F680} \u91CD\u65B0\u6D4B\u8BD5 (Test Again)</span>';

          const diagResults = document.getElementById('diagResults');
          const diagItems = document.getElementById('diagItems');
          const diagSummary = document.getElementById('diagSummary');

          diagResults.className = 'diag-results show';
          diagItems.innerHTML = '';
          diagSummary.className = 'diag-summary error';
          diagSummary.innerText = '\u6D4B\u8BD5\u5931\u8D25: ' + msg.error;
          break;
        }

        case 'restoreResult': {
          const restoreBtn = document.getElementById('restoreBtn');
          restoreBtn.disabled = false;
          restoreBtn.innerHTML = '<span>\u{1F504} \u4E00\u952E\u5F7B\u5E95\u590D\u539F\u8FDC\u7A0B\u73AF\u5883 (Clean Restore)</span>';

          const msgEl = document.getElementById('restoreStatusMsg');
          msgEl.className = 'status-msg show ' + (msg.success ? 'success' : 'error');
          msgEl.innerText = msg.message;

          setTimeout(() => {
            msgEl.className = 'status-msg';
          }, 5000);
          break;
        }
      }
    });

    function updateStatusUI(enabled) {
      currentEnabled = enabled;
      const badge = document.getElementById('headerStatusBadge');
      const toggleBtn = document.getElementById('toggleBtn');

      if (enabled) {
        badge.className = 'header-badge badge-on';
        badge.innerText = '\u25CF \u4EE3\u7406\u6A21\u5F0F\u5DF2\u5F00\u542F';
        toggleBtn.innerText = '\u5207\u6362\u4E3A\u7EAF\u76F4\u8FDE (OFF)';
      } else {
        badge.className = 'header-badge badge-off';
        badge.innerText = '\u25CB \u7EAF\u76F4\u8FDE\u6A21\u5F0F';
        toggleBtn.innerText = '\u5207\u6362\u4E3A\u4EE3\u7406\u6A21\u5F0F (ON)';
      }
    }

    function renderDiagnosticReport(report) {
      const diagResults = document.getElementById('diagResults');
      const diagItems = document.getElementById('diagItems');
      const diagSummary = document.getElementById('diagSummary');

      diagResults.className = 'diag-results show';
      diagItems.innerHTML = '';

      for (const step of report.steps) {
        const item = document.createElement('div');
        item.className = 'diag-item ' + step.status;

        const badgeClass = step.status === 'success' ? 'pass' : step.status === 'warning' ? 'warn' : 'fail';
        const badgeText = step.status === 'success' ? 'PASS' : step.status === 'warning' ? 'WARN' : 'FAIL';
        const icon = step.status === 'success' ? '\u2713' : step.status === 'warning' ? '!' : '\u2717';

        item.innerHTML = \`
          <div class="diag-header">
            <div class="diag-name">
              <span>\${icon}</span>
              <span>\${step.name}</span>
            </div>
            <span class="diag-badge \${badgeClass}">\${badgeText}</span>
          </div>
          <div class="diag-msg">\${step.message}</div>
        \`;

        diagItems.appendChild(item);
      }

      diagSummary.className = 'diag-summary ' + report.overallStatus;
      diagSummary.innerText = report.summary;
    }
  </script>
</body>
</html>`}};function Z(d){let t=new M,o=new B(t),e=t.getDeployer(),s=new I(t),n=async()=>{if(!u.env.remoteName||!u.workspace.getConfiguration("antigravityRemoteProxy").get("autoSetup",!0))return;let c=await t.waitForRemoteHost(12,500);if(c)try{await t.syncStatusFromRemote();let l=t.getProxyPort(),p=t.getProxyHost(),g=p,f=l;if(t.isEnabled())if(b.isLoopbackHost(p)){let v=await t.getTunnelManager().startTunnelWithFallback(c,l,l);g="127.0.0.1",f=v.remotePort}else t.getTunnelManager().stopTunnel();if(!await e.isDeployed(c))await e.deploy(c,g,f);else if(t.isEnabled()){let H=`mkdir -p "$HOME/.antigravity-ide-server" && printf 'PROXY_HOST="%s"\\nPROXY_PORT="%s"\\n' '${g.replace(/'/g,"")}' '${f}' > "$HOME/.antigravity-ide-server/proxy.conf"`;await h.execRemote(c,H,4e3)}t.isEnabled()&&await t.restartAgy(c),await o.update()}catch{}},a=async()=>{if(!(u.env.remoteName||!u.workspace.getConfiguration("antigravityRemoteProxy").get("autoSetup",!0)))try{let c=t.getProxyPort(),l=t.getProxyHost();if(t.isEnabled()){let p=u.workspace.getConfiguration("http"),g=p.inspect("proxy")?.globalValue,f=`http://${l}:${c}`;g!==f&&(await p.update("proxy",f,u.ConfigurationTarget.Global),await t.restartLocalAgy())}await o.update()}catch{}};u.env.remoteName?n():a(),d.subscriptions.push(u.workspace.onDidChangeWorkspaceFolders(()=>{u.env.remoteName?n():a()})),o.init(d),d.subscriptions.push(u.commands.registerCommand("antigravityRemoteProxy.openSettings",()=>{T.createOrShow(d.extensionUri,t,s)}),u.commands.registerCommand("antigravityRemoteProxy.menu",async()=>{let i=t.isEnabled(),r=t.getProxyHost(),c=t.getProxyPort(),l=t.detectRemoteHost(),p=l?`\u8FDC\u7A0B: ${l}`:"Windows \u672C\u673A",g=[{label:"$(gear) \u6253\u5F00\u4EE3\u7406\u914D\u7F6E\u4E0E\u8FDE\u901A\u6D4B\u8BD5\u9762\u677F (Settings & Test)",description:`\u4FEE\u6539\u4E3B\u673A(${r})\u4E0E\u7AEF\u53E3(${c})\uFF0C\u7F51\u7EDC\u8FDE\u901A\u6027\u8BCA\u65AD [\u73AF\u5883: ${p}]`,action:"settings"},{label:i?"$(circle-slash) \u5207\u6362\u4E3A\u7EAF\u76F4\u8FDE\u6A21\u5F0F (Disable Proxy)":"$(plug) \u5207\u6362\u4E3A\u4EE3\u7406\u52A0\u901F\u6A21\u5F0F (Enable Proxy)",description:i?`\u5173\u95ED\u4EE3\u7406\uFF0CAI \u6838\u5FC3\u670D\u52A1\u6062\u590D\u76F4\u8FDE [\u5F53\u524D\u73AF\u5883: ${p}]`:`\u5F00\u542F\u4EE3\u7406\uFF0CAI \u6838\u5FC3\u670D\u52A1\u8D70 ${r}:${c} \u4EE3\u7406\u52A0\u901F [\u5F53\u524D\u73AF\u5883: ${p}]`,action:"toggle"},{label:"$(checklist) \u8FD0\u884C\u7F51\u7EDC\u8FDE\u901A\u6027\u8BCA\u65AD (Run Diagnostics)",description:"\u6D4B\u8BD5\u4EE3\u7406\u7AEF\u53E3\u3001Google AI \u6838\u5FC3\u63A5\u53E3\u4E0E Google \u8D26\u53F7\u8BA4\u8BC1 (OAuth2) \u72B6\u6001",action:"diagnose"},{label:"$(refresh) \u91CD\u542F AI \u6838\u5FC3\u670D\u52A1 (Restart Agy Service)",description:"\u5F3A\u5236\u7EC8\u6B62\u5E76\u91CD\u65B0\u52A0\u8F7D agy \u670D\u52A1\uFF0C\u7ACB\u5373\u5E94\u7528\u6700\u65B0\u4EE3\u7406\u914D\u7F6E",action:"restartAgy"}],f=await u.window.showQuickPick(g,{placeHolder:`Antigravity \u4EE3\u7406\u5FEB\u6377\u83DC\u5355 (\u5F53\u524D: ${i?"\u5DF2\u5F00\u542F":"\u7EAF\u76F4\u8FDE"} | \u73AF\u5883: ${p})`});if(f)if(f.action==="settings")T.createOrShow(d.extensionUri,t,s);else if(f.action==="toggle"){let w=await t.toggle();await o.update(),u.window.showInformationMessage(w?`Antigravity \u4EE3\u7406 [${p}]: \u5DF2\u3010\u5F00\u542F (ON)\u3011\uFF0C\u4EE3\u7406\u52A0\u901F\u5DF2\u5C31\u7EEA\u3002`:`Antigravity \u4EE3\u7406 [${p}]: \u5DF2\u3010\u5173\u95ED (OFF)\u3011\uFF0C\u5DF2\u6062\u590D\u7EAF\u76F4\u8FDE\u6A21\u5F0F\u3002`)}else f.action==="diagnose"?await s.run():f.action==="restartAgy"&&(l?(await t.restartAgy(l),u.window.showInformationMessage(`[${l}] \u8FDC\u7A0B agy \u670D\u52A1\u5DF2\u6210\u529F\u91CD\u542F\uFF01`)):(await t.restartLocalAgy(),u.window.showInformationMessage("[Windows \u672C\u673A] \u672C\u5730 agy.exe \u670D\u52A1\u5DF2\u91CD\u7F6E\u5E76\u91CD\u65B0\u52A0\u8F7D\uFF01")))}),u.commands.registerCommand("antigravityRemoteProxy.toggle",async()=>{let i=await t.toggle(),r=t.detectRemoteHost(),c=r?`\u8FDC\u7A0B: ${r}`:"Windows \u672C\u673A";await o.update(),i?u.window.showInformationMessage(`Antigravity \u4EE3\u7406 [${c}]: \u5DF2\u3010\u5F00\u542F (ON)\u3011\u3002`):u.window.showInformationMessage(`Antigravity \u4EE3\u7406 [${c}]: \u5DF2\u3010\u5173\u95ED (OFF)\u3011\uFF08\u7EAF\u76F4\u8FDE\uFF09\u3002`)}),u.commands.registerCommand("antigravityRemoteProxy.enable",async()=>{await t.enable(),await o.update(),u.window.showInformationMessage("Antigravity \u4EE3\u7406: \u5DF2\u3010\u5F00\u542F (ON)\u3011\u3002")}),u.commands.registerCommand("antigravityRemoteProxy.disable",async()=>{await t.disable(),await o.update(),u.window.showInformationMessage("Antigravity \u4EE3\u7406: \u5DF2\u3010\u5173\u95ED (OFF)\u3011\uFF08\u7EAF\u76F4\u8FDE\uFF09\u3002")}),u.commands.registerCommand("antigravityRemoteProxy.status",async()=>{let i=t.isEnabled(),r=t.getEffectiveRemoteEndpoint(),c=await t.checkPort(r.port,r.host),l=t.detectRemoteHost()||"Windows \u672C\u673A",p=r.shifted?`${r.host}:${r.port} (\u81EA\u52A8\u907F\u8BA9\u6620\u5C04 -> \u672C\u673A ${r.localPort})`:`${r.host}:${r.port}`,g=i?`[${l}] \u5F53\u524D\u72B6\u6001: \u3010\u5DF2\u5F00\u542F (ON)\u3011 | \u4EE3\u7406\u901A\u9053 ${p}: ${c?"\u2713 \u8FDE\u901A\u6B63\u5E38":"\u2717 \u672A\u8FDE\u901A"}`:`[${l}] \u5F53\u524D\u72B6\u6001: \u3010\u5DF2\u5173\u95ED (OFF)\u3011 | \u7EAF\u76F4\u8FDE\u6A21\u5F0F`;u.window.showInformationMessage(g),await o.update()}),u.commands.registerCommand("antigravityRemoteProxy.setupRemote",async()=>{let i=t.detectRemoteHost();if(!i){u.window.showWarningMessage("\u672A\u68C0\u6D4B\u5230\u8FDC\u7A0B SSH \u4E3B\u673A\u3002");return}let r=t.getProxyHost(),c=t.getProxyPort(),l=r,p=c;if(t.isEnabled())if(b.isLoopbackHost(r)){let f=await t.getTunnelManager().startTunnelWithFallback(i,c,c);l="127.0.0.1",p=f.remotePort}else t.getTunnelManager().stopTunnel();await e.deploy(i,l,p)&&(t.isEnabled()&&await t.restartAgy(i),u.window.showInformationMessage(`Antigravity \u8FDC\u7AEF\u4EE3\u7406\u7EC4\u4EF6\u5DF2\u6210\u529F\u90E8\u7F72\uFF01(${l}:${p})`),await o.update())}),u.commands.registerCommand("antigravityRemoteProxy.restore",async()=>{await t.restoreRemote()&&(u.window.showInformationMessage("\u73AF\u5883\u5DF2 100% \u5F7B\u5E95\u590D\u539F\u4E3A\u521D\u59CB\u7EAF\u51C0\u72B6\u6001\uFF01"),await o.update())}),u.commands.registerCommand("antigravityRemoteProxy.restartAgy",async()=>{let i=t.detectRemoteHost();i?(await t.restartAgy(i),u.window.showInformationMessage(`[${i}] \u8FDC\u7A0B agy \u670D\u52A1\u5DF2\u6210\u529F\u91CD\u542F\uFF01`)):(await t.restartLocalAgy(),u.window.showInformationMessage("[Windows \u672C\u673A] \u672C\u5730 agy.exe \u670D\u52A1\u5DF2\u91CD\u7F6E\u5E76\u91CD\u65B0\u52A0\u8F7D\uFF01"))}),t)}function tt(){}0&&(module.exports={activate,deactivate});
