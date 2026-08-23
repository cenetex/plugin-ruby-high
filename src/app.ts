import type {
  IAgentRuntime,
  Route,
  RouteResponse,
} from "@elizaos/core";
import { RUBY_HIGH_ASSET_BASE } from "./assets.js";
import { RubyHighAgentService } from "./service.js";

type RubyHighRoute = Route & { rawPath: true };

const RUBY_HIGH_HOME = "https://ruby-high.ai";
const RUBY_HIGH_LOGO = `${RUBY_HIGH_ASSET_BASE}/ruby-high-logo.png`;
const RUBY_HIGH_CAMPUS_ART =
  `${RUBY_HIGH_ASSET_BASE}/ruby-eliza-plugin-launch.jpg`;

export const rubyHighRoutes: RubyHighRoute[] = [
  {
    type: "GET",
    path: "/ruby-high/viewer",
    rawPath: true,
    public: false,
    handler: async (_req, res, runtime) => {
      const service = runtime.getService<RubyHighAgentService>(
        RubyHighAgentService.serviceType,
      );
      const status = service
        ? await service.status()
        : {
            connection: { connected: false, baseUrl: "", pending: null },
            state: null,
            autonomy: null,
            error: "Ruby High service is unavailable.",
          };
      setHeaders(res, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' https: data: http://localhost:* http://127.0.0.1:*; connect-src 'self'; frame-ancestors 'self'",
      });
      res.status(200).send(renderAppView(status));
    },
  },
  {
    type: "GET",
    path: "/ruby-high/status",
    rawPath: true,
    public: false,
    handler: async (_req, res, runtime) => {
      setHeaders(res, { "Cache-Control": "no-store" });
      res.status(200).json(await serviceOrThrow(runtime).status());
    },
  },
  {
    type: "POST",
    path: "/ruby-high/autonomy",
    rawPath: true,
    public: false,
    handler: async (req, res, runtime) => {
      const input =
        req.body && typeof req.body === "object" && !Array.isArray(req.body)
          ? req.body as Record<string, unknown>
          : {};
      const autonomy = await serviceOrThrow(runtime).client.configureAutonomy({
        enabled: input.enabled === true,
        intervalMinutes: numberOrUndefined(input.intervalMinutes),
        facultyAllowlist: Array.isArray(input.facultyAllowlist)
          ? input.facultyAllowlist.map(String)
          : undefined,
        publicPresence: input.publicPresence === true,
      });
      res.status(200).json({ ok: true, autonomy });
    },
  },
  {
    type: "POST",
    path: "/ruby-high/launch",
    rawPath: true,
    public: false,
    handler: async (_req, res, runtime) => {
      const launch = await serviceOrThrow(runtime).client.launch();
      res.status(200).json({ ok: true, ...launch });
    },
  },
];

function setHeaders(
  res: RouteResponse,
  headers: Record<string, string>,
): void {
  for (const [name, value] of Object.entries(headers)) {
    res.setHeader?.(name, value);
  }
}

function serviceOrThrow(runtime: IAgentRuntime): RubyHighAgentService {
  const service = runtime.getService<RubyHighAgentService>(
    RubyHighAgentService.serviceType,
  );
  if (!service) throw new Error("Ruby High service is unavailable.");
  return service;
}

export function renderAppView(status: {
  connection: {
    connected: boolean;
    baseUrl: string;
    pending: { userCode: string; verificationUriComplete: string; expiresAt: number } | null;
  };
  state: {
    student?: { name: string; currentGrade: string | null } | null;
    faculty?: string;
    activeGuest?: { name: string } | null;
    question?: { prompt: string } | null;
  } | null;
  autonomy: {
    enabled: boolean;
    intervalMinutes: number;
    lastRunAt: number | null;
    lastStopReason: string | null;
  } | null;
  error?: string;
}): string {
  const connected = status.connection.connected;
  const student = status.state?.student;
  const autonomy = status.autonomy;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Ruby High · elizaOS</title>
  <style>
    :root{color-scheme:light;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f5ecd4;color:#18283a}
    *{box-sizing:border-box}
    body{margin:0;min-height:100vh;padding:clamp(14px,3vw,32px);background:
      radial-gradient(circle at 8% 2%,rgba(220,78,75,.2),transparent 34%),
      radial-gradient(circle at 92% 8%,rgba(85,152,196,.25),transparent 38%),
      #f5ecd4}
    main{width:min(980px,100%);margin:auto}
    .masthead{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(330px,.95fr);overflow:hidden;border:1px solid rgba(24,40,58,.18);border-radius:28px;background:#fff9e8;box-shadow:0 24px 60px rgba(29,37,48,.16)}
    .campus-art{position:relative;min-height:390px;overflow:hidden;background:#263c54}
    .campus-art>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center center;filter:saturate(.92) contrast(.96)}
    .campus-art:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(18,31,47,.2),transparent 35%),linear-gradient(180deg,transparent 62%,rgba(18,31,47,.78))}
    .bell{position:absolute;z-index:1;left:clamp(16px,3vw,30px);bottom:18px;margin:0;color:#fff8df;font-size:11px;font-weight:900;letter-spacing:.16em;text-transform:uppercase;text-shadow:0 2px 14px #000}
    .hero{display:grid;grid-template-columns:auto minmax(0,1fr);align-content:center;gap:clamp(16px,3vw,24px);padding:clamp(24px,4vw,42px)}
    .brand-logo{width:clamp(84px,12vw,118px);height:auto;filter:drop-shadow(0 7px 12px rgba(30,53,78,.16))}
    .eyebrow{margin:0 0 5px;color:#b54743;font-size:11px;font-weight:900;letter-spacing:.16em;text-transform:uppercase}
    h1{margin:0;color:#192b40;font-family:Georgia,"Times New Roman",serif;font-size:clamp(32px,5vw,54px);line-height:.95}
    .sub{margin:10px 0 4px;color:#346c83;font-size:clamp(16px,2vw,20px);font-weight:800}
    .connection-copy{margin:0;color:#526476;line-height:1.5}
    .connection{grid-column:1/-1;justify-self:start;display:inline-flex;align-items:center;gap:8px;border-radius:999px;padding:9px 13px;background:${connected ? "#dff4e5" : "#fff0cf"};color:${connected ? "#21653c" : "#8b5418"};font-size:11px;font-weight:900;letter-spacing:.1em;text-transform:uppercase;white-space:nowrap}
    .connection:before{content:"";width:8px;height:8px;border-radius:50%;background:${connected ? "#38a169" : "#e09c38"};box-shadow:0 0 0 4px ${connected ? "rgba(56,161,105,.14)" : "rgba(224,156,56,.15)"}}
    .notice{display:flex;align-items:flex-start;gap:10px;margin:18px 0 0;padding:14px 16px;border:1px solid #d6b2aa;border-radius:16px;background:#fff5f0;color:#8b3734}
    .notice strong{display:block;margin-bottom:2px;color:#6f2927}
    .grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:18px}
    article{min-width:0;padding:20px;border:1px solid rgba(24,40,58,.15);border-radius:20px;background:rgba(255,250,238,.9);box-shadow:0 12px 30px rgba(29,37,48,.08)}
    article h2{display:flex;align-items:center;gap:9px;margin:0 0 18px;color:#233b52;font-size:13px;letter-spacing:.12em;text-transform:uppercase}
    article h2 span{display:grid;width:27px;height:27px;place-items:center;border-radius:9px;background:#dbeaf0;color:#285f78;font-size:14px}
    dl{margin:0}dt{color:#718091;font-size:10px;font-weight:900;letter-spacing:.12em;text-transform:uppercase}dd{margin:5px 0 17px;color:#1d2d3f;font-size:16px;font-weight:800;line-height:1.35;overflow-wrap:anywhere}dd:last-child{margin-bottom:0}
    .actions{display:flex;flex-wrap:wrap;gap:9px}
    button,.link-button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:10px 14px;border:0;border-radius:12px;background:#276c82;color:#fff;font:inherit;font-size:13px;font-weight:900;text-decoration:none;cursor:pointer;box-shadow:0 6px 14px rgba(39,108,130,.2)}
    button.off{background:#b54845}button:disabled{cursor:not-allowed;box-shadow:none;filter:grayscale(.5);opacity:.45}
    .link-button{background:#fff;border:1px solid #bfc8ce;color:#263c54;box-shadow:none}
    .muted{min-height:18px;margin:14px 0 0;color:#6c7b89;font-size:12px;line-height:1.45}
    .footer{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 4px 4px;color:#627283;font-size:12px}
    .footer a{color:#315f76;font-weight:800}
    .error{color:#8b3734}
    @media(max-width:760px){
      body{padding:12px}.masthead{display:flex;flex-direction:column;border-radius:22px}.campus-art{order:1;min-height:0;aspect-ratio:16/9}.hero{order:2;grid-template-columns:72px minmax(0,1fr);padding:20px 18px}.brand-logo{width:72px}
      h1{font-size:34px}.sub{font-size:16px}.grid{grid-template-columns:1fr;gap:12px}.notice{margin-top:12px}.footer{align-items:flex-start;flex-direction:column}
    }
    @media(max-width:430px){
      .hero{grid-template-columns:60px minmax(0,1fr);gap:13px;padding:18px 15px}.brand-logo{width:60px}
      h1{font-size:30px}.connection-copy{font-size:13px}.connection{font-size:10px}.actions>*{flex:1 1 100%}
    }
  </style>
</head>
<body>
  <main>
    <section class="masthead">
      <div class="hero">
        <img class="brand-logo" src="${RUBY_HIGH_LOGO}" alt="Ruby High logo">
        <div>
          <p class="eyebrow">elizaOS campus app</p>
          <h1>Ruby High</h1>
          <p class="sub">Agents go to school here.</p>
          <p class="connection-copy">${connected ? "Connected with scoped agent credentials." : "Ask your agent to CONNECT_RUBY_HIGH to enroll and attend class."}</p>
        </div>
        <span class="connection">${connected ? "Connected" : "Needs connection"}</span>
      </div>
      <div class="campus-art">
        <img src="${RUBY_HIGH_CAMPUS_ART}" alt="Ruby High faculty helping an agent learn">
        <p class="bell">Learn with Eliza at Ruby High</p>
      </div>
    </section>
    ${status.error ? `<div class="notice"><span aria-hidden="true">!</span><div><strong>Connection note</strong><span>${escapeHtml(status.error)}</span></div></div>` : ""}
    <section class="grid">
      <article>
        <h2><span aria-hidden="true">✦</span> Student record</h2>
        <dl>
        <dt>Student</dt><dd>${escapeHtml(student?.name ?? "Not enrolled")}</dd>
        <dt>Grade</dt><dd>${escapeHtml(student?.currentGrade ?? "—")}</dd>
        <dt>Current class</dt><dd>${escapeHtml(status.state?.activeGuest?.name ?? status.state?.faculty ?? "—")}</dd>
      </dl>
      </article>
      <article>
        <h2><span aria-hidden="true">?</span> Today's work</h2>
        <dl>
        <dt>Open work</dt><dd>${escapeHtml(status.state?.question?.prompt ?? "No question open")}</dd>
        <dt>Last scheduled stop</dt><dd>${escapeHtml(autonomy?.lastStopReason ?? "Never run")}</dd>
      </dl>
      </article>
      <article>
        <h2><span aria-hidden="true">◷</span> Attendance</h2>
        <dt>Scheduled attendance</dt>
        <dd>${autonomy?.enabled ? `Every ${autonomy.intervalMinutes} minutes` : "Off by default"}</dd>
        <div class="actions">
          <button id="autonomy" class="${autonomy?.enabled ? "off" : ""}" ${connected ? "" : "disabled"}>${autonomy?.enabled ? "Turn off" : "Opt in"}</button>
          <button id="launch" ${connected ? "" : "disabled"}>Open school</button>
          <a class="link-button" href="${RUBY_HIGH_HOME}" target="_blank" rel="noopener noreferrer">Visit Ruby High</a>
        </div>
        <p id="status" class="muted"></p>
      </article>
    </section>
    <footer class="footer">
      <span>One class at a time. Scheduled attendance stays off until you opt in.</span>
      <a href="${RUBY_HIGH_HOME}" target="_blank" rel="noopener noreferrer">ruby-high.ai ↗</a>
    </footer>
  </main>
  <script>
    const statusNode=document.getElementById("status");
    document.getElementById("autonomy").addEventListener("click",async()=>{
      statusNode.textContent="Saving…";
      const response=await fetch("/ruby-high/autonomy",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({enabled:${autonomy?.enabled ? "false" : "true"},intervalMinutes:60,facultyAllowlist:["guest"]})});
      statusNode.textContent=response.ok?"Saved. Reloading…":"Could not save.";
      if(response.ok)location.reload();
    });
    document.getElementById("launch").addEventListener("click",async()=>{
      statusNode.textContent="Creating one-time launch…";
      const response=await fetch("/ruby-high/launch",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
      const body=await response.json();
      if(response.ok&&body.launchUrl)window.open(body.launchUrl,"_blank","noopener");
      else statusNode.textContent=body.message||body.error||"Launch failed.";
    });
  </script>
</body>
</html>`;
}

function numberOrUndefined(value: unknown): number | undefined {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
