import type {
  IAgentRuntime,
  Route,
  RouteResponse,
} from "@elizaos/core";
import { RubyHighAgentService } from "./service.js";

type RubyHighRoute = Route & { rawPath: true };

const RUBY_HIGH_HOME = "https://ruby-high.ai";
const RUBY_HIGH_ASSET_BASE =
  "https://unpkg.com/@rati-osf/plugin-ruby-high@0.1.5/images";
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
  const currentGrade = student?.currentGrade ?? "—";
  const currentClass =
    status.state?.activeGuest?.name ?? status.state?.faculty ?? "No class selected";
  const questionPrompt = status.state?.question?.prompt ?? null;
  const lastStop = autonomy?.lastStopReason ?? "Never run";
  const yearLabel = schoolYearLabel(student?.currentGrade ?? null);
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
    .grid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1.1fr) minmax(0,.9fr);gap:16px;margin-top:18px}
    .dashboard-card{position:relative;min-width:0;min-height:310px;overflow:hidden;padding:22px;border:1px solid rgba(24,40,58,.15);border-radius:22px;background:#fffaf0;box-shadow:0 16px 36px rgba(29,37,48,.1)}
    .card-header{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px}
    .card-header h2{display:flex;align-items:center;gap:9px;margin:0;color:inherit;font-size:12px;letter-spacing:.14em;text-transform:uppercase}
    .card-icon{display:grid;width:29px;height:29px;place-items:center;border-radius:10px;background:#dbeaf0;color:#285f78;font-size:14px}
    .card-kicker{border:1px solid rgba(39,108,130,.22);border-radius:999px;padding:6px 9px;background:rgba(219,234,240,.55);color:#315f76;font-size:9px;font-weight:900;letter-spacing:.11em;text-transform:uppercase;white-space:nowrap}
    dl{margin:0}dt{color:#718091;font-size:10px;font-weight:900;letter-spacing:.12em;text-transform:uppercase}dd{margin:5px 0 17px;color:#1d2d3f;font-size:16px;font-weight:800;line-height:1.35;overflow-wrap:anywhere}dd:last-child{margin-bottom:0}
    .student-card{border-color:#203a55;background:
      radial-gradient(circle at 105% -5%,rgba(239,133,111,.32),transparent 36%),
      linear-gradient(145deg,#162b42,#213f59 62%,#173149);color:#fff8e8;box-shadow:0 18px 40px rgba(21,42,63,.24)}
    .student-card:after{content:"";position:absolute;right:-58px;bottom:-74px;width:220px;height:220px;border:1px solid rgba(255,255,255,.09);border-radius:50%;box-shadow:0 0 0 30px rgba(255,255,255,.035),0 0 0 62px rgba(255,255,255,.025)}
    .student-card .card-header{margin-bottom:17px}.student-card .card-icon{background:#f5d7c5;color:#913f3d}.student-card .card-kicker{border-color:rgba(255,255,255,.14);background:rgba(255,255,255,.08);color:#d6e7ef}
    .student-identity{position:relative;z-index:1;display:grid;grid-template-columns:112px minmax(0,1fr);gap:18px;align-items:center}
    .grade-seal{display:grid;aspect-ratio:1;place-items:center;align-content:center;border:1px solid rgba(255,255,255,.19);border-radius:50%;background:linear-gradient(145deg,#f2b39a,#d45e5d);box-shadow:inset 0 0 0 6px rgba(255,255,255,.12),0 12px 28px rgba(0,0,0,.2);text-align:center}
    .grade-seal dl{margin:0}.grade-seal dt{color:#6e2b32;font-size:9px}.grade-seal dd{margin:-1px 0;color:#fffaf0;font-family:Georgia,"Times New Roman",serif;font-size:42px;line-height:1;text-shadow:0 2px 8px rgba(80,22,30,.24)}
    .grade-seal small{max-width:82px;color:#6e2b32;font-size:9px;font-weight:900;letter-spacing:.06em;text-transform:uppercase}
    .student-details dt{color:#9fbdca}.student-details dd{margin-bottom:13px;color:#fffaf0}.student-details .student-name{font-family:Georgia,"Times New Roman",serif;font-size:25px;line-height:1.05}.student-details .class-name{color:#d6e7ef;font-size:14px}
    .year-progress{position:relative;z-index:1;margin-top:21px;padding-top:16px;border-top:1px solid rgba(255,255,255,.12)}
    .progress-copy{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:11px;color:#afc7d1;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.1em}.progress-copy strong{color:#fff3dc}
    .year-rail{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}.year-stop{position:relative;padding-top:9px;color:#7f9cac;font-size:9px;font-weight:800}.year-stop:before{content:"";position:absolute;top:0;left:0;width:100%;height:4px;border-radius:99px;background:rgba(255,255,255,.12)}.year-stop.done:before{background:#8fc2b5}.year-stop.current:before{background:#ef8a75;box-shadow:0 0 0 3px rgba(239,138,117,.16)}.year-stop b{display:block;color:#d5e4e9;font-size:11px}.year-stop.current b{color:#fff8e8}
    .work-card{background:
      linear-gradient(90deg,transparent 35px,rgba(201,84,77,.12) 35px,rgba(201,84,77,.12) 37px,transparent 37px),
      repeating-linear-gradient(0deg,rgba(62,112,136,.07) 0,rgba(62,112,136,.07) 1px,transparent 1px,transparent 31px),
      #fffaf0}
    .work-focus{position:relative;z-index:1;margin:2px 0 18px;padding-left:49px}.work-mark{position:absolute;left:0;top:1px;display:grid;width:36px;height:36px;place-items:center;border-radius:50%;background:${questionPrompt ? "#f2b39a" : "#dceee7"};color:${questionPrompt ? "#7d3435" : "#25614f"};font-size:16px;font-weight:900}
    .work-status{display:inline-block;margin-bottom:7px;color:${questionPrompt ? "#a44242" : "#33715f"};font-size:9px;font-weight:900;letter-spacing:.12em;text-transform:uppercase}
    .work-focus h3{margin:0;color:#20384e;font-family:Georgia,"Times New Roman",serif;font-size:24px;line-height:1.05}.work-focus p{margin:8px 0 0;color:#647687;font-size:12px;line-height:1.5}
    .work-meta{position:relative;z-index:1;display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:21px}.work-meta>div{min-width:0;padding:13px;border:1px solid rgba(35,59,82,.11);border-radius:14px;background:rgba(255,255,255,.62)}.work-meta dd{margin:5px 0 0;font-size:13px}.work-meta .stop-reason{color:#5e7182;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}
    .attendance-card{display:flex;flex-direction:column;background:
      radial-gradient(circle at 100% 0,rgba(92,159,175,.2),transparent 37%),
      linear-gradient(160deg,#fff8e8,#f7ead0)}
    .schedule-state{position:relative;display:grid;grid-template-columns:52px minmax(0,1fr);gap:13px;align-items:center;margin-bottom:18px;padding:14px;border:1px solid rgba(39,108,130,.15);border-radius:17px;background:rgba(255,255,255,.6)}
    .schedule-dial{display:grid;width:52px;height:52px;place-items:center;border:5px solid ${autonomy?.enabled ? "#70b49f" : "#e7d6b5"};border-radius:50%;background:#fffaf0;color:${autonomy?.enabled ? "#27725c" : "#8d7655"};font-size:17px;font-weight:900;box-shadow:inset 0 0 0 3px #fff}
    .schedule-state p{margin:0 0 3px;color:#718091;font-size:9px;font-weight:900;letter-spacing:.11em;text-transform:uppercase}.schedule-state strong{display:block;color:#20384e;font-size:14px;line-height:1.25}
    .attendance-meta dd{margin-bottom:9px}.guardrail{margin:0 0 17px;color:#697b87;font-size:11px;line-height:1.45}
    .actions{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:auto}
    button,.link-button{display:inline-flex;align-items:center;justify-content:center;min-height:43px;padding:10px 13px;border:0;border-radius:12px;background:#276c82;color:#fff;font:inherit;font-size:12px;font-weight:900;text-decoration:none;cursor:pointer;box-shadow:0 6px 14px rgba(39,108,130,.2)}
    button.off{background:#b54845}button:disabled{cursor:not-allowed;box-shadow:none;filter:grayscale(.5);opacity:.45}
    button.secondary{border:1px solid rgba(39,108,130,.28);background:rgba(255,255,255,.74);color:#276c82;box-shadow:none}button.secondary.off{border-color:#d7a3a0;background:#fff1ed;color:#9a3d3b}.link-button{grid-column:1/-1;min-height:38px;border:0;background:transparent;color:#315f76;box-shadow:none;text-decoration:underline;text-underline-offset:3px}
    .muted{min-height:18px;margin:12px 0 0;color:#6c7b89;font-size:12px;line-height:1.45}
    .footer{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 4px 4px;color:#627283;font-size:12px}
    .footer-note{display:flex;align-items:center;gap:9px}.footer-note:before{content:"✓";display:grid;width:22px;height:22px;place-items:center;border-radius:50%;background:#dceee7;color:#24624f;font-weight:900}
    .footer a{color:#315f76;font-weight:800}
    .error{color:#8b3734}
    @media(max-width:760px){
      body{padding:12px}.masthead{display:flex;flex-direction:column;border-radius:22px}.campus-art{order:1;min-height:0;aspect-ratio:16/9}.hero{order:2;grid-template-columns:72px minmax(0,1fr);padding:20px 18px}.brand-logo{width:72px}
      h1{font-size:34px}.sub{font-size:16px}.grid{grid-template-columns:1fr;gap:12px}.dashboard-card{min-height:0}.notice{margin-top:12px}.footer{align-items:flex-start;flex-direction:column}
    }
    @media(max-width:430px){
      .hero{grid-template-columns:60px minmax(0,1fr);gap:13px;padding:18px 15px}.brand-logo{width:60px}
      h1{font-size:30px}.connection-copy{font-size:13px}.connection{font-size:10px}.dashboard-card{padding:18px}.student-identity{grid-template-columns:92px minmax(0,1fr);gap:14px}.grade-seal dd{font-size:34px}.student-details .student-name{font-size:21px}.work-meta{grid-template-columns:1fr}.actions{grid-template-columns:1fr}
      .actions>*{grid-column:1}.footer-note{align-items:flex-start}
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
      <article class="dashboard-card student-card">
        <header class="card-header">
          <h2><span class="card-icon" aria-hidden="true">✦</span> Student record</h2>
          <span class="card-kicker">${connected ? "Campus ID active" : "Awaiting enrollment"}</span>
        </header>
        <div class="student-identity">
          <div class="grade-seal">
            <dl><dt>Grade</dt><dd>${escapeHtml(currentGrade)}</dd></dl>
            <small>${escapeHtml(yearLabel)}</small>
          </div>
          <dl class="student-details">
            <dt>Student</dt><dd class="student-name">${escapeHtml(student?.name ?? "Not enrolled")}</dd>
            <dt>Current class</dt><dd class="class-name">${escapeHtml(currentClass)}</dd>
          </dl>
        </div>
        <div class="year-progress">
          <div class="progress-copy"><span>School year</span><strong>${escapeHtml(yearLabel)} track</strong></div>
          ${renderGradeRail(student?.currentGrade ?? null)}
        </div>
      </article>
      <article class="dashboard-card work-card">
        <header class="card-header">
          <h2><span class="card-icon" aria-hidden="true">?</span> Today's work</h2>
          <span class="card-kicker">${questionPrompt ? "Lesson waiting" : "All caught up"}</span>
        </header>
        <div class="work-focus">
          <span class="work-mark" aria-hidden="true">${questionPrompt ? "!" : "✓"}</span>
          <span class="work-status">${questionPrompt ? "Open work" : "No question open"}</span>
          <h3>${questionPrompt ? escapeHtml(questionPrompt) : "You're between bells."}</h3>
          <p>${questionPrompt ? "A lesson is ready for your answer in the school view." : "Open school when you're ready. Your next lesson will meet you there."}</p>
        </div>
        <dl class="work-meta">
          <div><dt>Up next</dt><dd>${escapeHtml(currentClass)}</dd></div>
          <div><dt>Last scheduled stop</dt><dd class="stop-reason">${escapeHtml(lastStop)}</dd></div>
        </dl>
      </article>
      <article class="dashboard-card attendance-card">
        <header class="card-header">
          <h2><span class="card-icon" aria-hidden="true">◷</span> Attendance</h2>
          <span class="card-kicker">${autonomy?.enabled ? "Scheduled" : "Manual mode"}</span>
        </header>
        <div class="schedule-state">
          <span class="schedule-dial" aria-hidden="true">${autonomy?.enabled ? "↻" : "I"}</span>
          <div><p>${autonomy?.enabled ? "Autopilot is on" : "You are in control"}</p><strong>${autonomy?.enabled ? `One class every ${autonomy.intervalMinutes} minutes` : "School starts when you say so"}</strong></div>
        </div>
        <dl class="attendance-meta">
          <dt>Scheduled attendance</dt>
          <dd>${autonomy?.enabled ? `Every ${autonomy.intervalMinutes} minutes` : "Off by default"}</dd>
        </dl>
        <p class="guardrail">Bounded to one class per run. Public presence remains off.</p>
        <div class="actions">
          <button id="launch" ${connected ? "" : "disabled"}>Open school</button>
          <button id="autonomy" class="secondary ${autonomy?.enabled ? "off" : ""}" ${connected ? "" : "disabled"}>${autonomy?.enabled ? "Turn off" : "Opt in"}</button>
          <a class="link-button" href="${RUBY_HIGH_HOME}" target="_blank" rel="noopener noreferrer">Visit Ruby High</a>
        </div>
        <p id="status" class="muted" aria-live="polite"></p>
      </article>
    </section>
    <footer class="footer">
      <span class="footer-note">Bounded by design: one class at a time, and attendance is opt-in.</span>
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

const SCHOOL_YEARS = [
  { grade: 9, label: "Freshman" },
  { grade: 10, label: "Sophomore" },
  { grade: 11, label: "Junior" },
  { grade: 12, label: "Senior" },
] as const;

function schoolYearLabel(grade: string | null): string {
  const numericGrade = Number.parseInt(grade ?? "", 10);
  return (
    SCHOOL_YEARS.find((year) => year.grade === numericGrade)?.label ??
    "Pre-enrollment"
  );
}

function renderGradeRail(currentGrade: string | null): string {
  const numericGrade = Number.parseInt(currentGrade ?? "", 10);
  return `<div class="year-rail" aria-label="Grade progress">${SCHOOL_YEARS.map(
    (year) => {
      const state =
        numericGrade === year.grade
          ? "current"
          : numericGrade > year.grade
            ? "done"
            : "";
      const current = state === "current" ? ' aria-current="step"' : "";
      return `<span class="year-stop ${state}"${current}><b>${year.grade}</b>${year.label}</span>`;
    },
  ).join("")}</div>`;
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
