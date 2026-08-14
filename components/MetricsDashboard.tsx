"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, BriefcaseBusiness, CalendarDays, CheckCircle2, FlaskConical, GitPullRequest, LayoutDashboard, Moon, RefreshCw, Sun, TimerReset, Trophy, User, Users } from "lucide-react";
import type { MetricsResult } from "@/lib/metrics";
import CustomSelect from "@/components/CustomSelect";
import ErrorToastViewport from "@/components/ErrorToast";

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function monthOptions() {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - index);
    return {
      value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(date)
    };
  });
}

function MetricCard({ icon, label, value, detail, tone }: { icon: React.ReactNode; label: string; value: number | string; detail: string; tone: string }) {
  return (
    <article className="metric-kpi">
      <span className="metric-kpi-icon" style={{ color: tone, background: `color-mix(in srgb, ${tone} 12%, var(--surface))` }}>{icon}</span>
      <div><p>{label}</p><strong>{value}</strong><small>{detail}</small></div>
    </article>
  );
}

export default function MetricsDashboard() {
  const [month, setMonth] = useState(currentMonthKey);
  const [scope, setScope] = useState<"individual" | "team">("individual");
  const [sprint, setSprint] = useState("");
  const [data, setData] = useState<MetricsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [darkTheme, setDarkTheme] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDarkTheme(document.documentElement.dataset.theme === "dark"), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ month, scope });
    if (sprint) params.set("sprint", sprint);
    fetch(`/api/metrics?${params}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setData(result);
      })
      .catch((reason) => {
        if (reason instanceof Error && reason.name !== "AbortError") setError(reason.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [month, scope, sprint]);

  const maxDaily = useMemo(() =>
    Math.max(1, ...(data?.daily.map((day) => day.delivered + day.rejectedPullRequests + day.rejectedTests) ?? [1])),
  [data]);
  const maxPerson = useMemo(() =>
    Math.max(1, ...(data?.people.map((person) => person.delivered + person.rejectedPullRequests + person.rejectedTests) ?? [1])),
  [data]);

  function toggleTheme() {
    const next = !darkTheme;
    setDarkTheme(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    localStorage.setItem("jira-focus:theme", next ? "dark" : "light");
  }

  function beginFilterChange() {
    setLoading(true);
    setError("");
  }

  return (
    <main>
      <ErrorToastViewport items={[{ id: "metrics", message: error, onDismiss: () => setError("") }]} />
      <style>{`
        .main-nav{display:flex;align-items:center;gap:4px;padding:4px;background:var(--surface-soft);border-radius:10px}
        .main-nav a{display:flex;align-items:center;gap:6px;padding:7px 10px;border-radius:7px;color:var(--muted);font-size:10px;font-weight:700;text-decoration:none}
        .main-nav a.active{background:var(--surface);color:var(--green);box-shadow:0 2px 7px rgba(0,0,0,.06)}
        .metrics-page{max-width:1220px;margin:auto;padding:36px 28px 70px}
        .metrics-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin-bottom:22px}
        .metrics-hero h1{font:700 30px/1.15 var(--font-display);letter-spacing:-1px;margin:0}
        .metrics-hero>div>p:last-child{margin:8px 0 0;color:var(--muted);font-size:12px}
        .metric-filters{display:flex;align-items:center;flex-wrap:wrap;gap:9px;padding:13px;background:var(--surface);border:1px solid var(--line);border-radius:14px;margin-bottom:18px}
        .metric-filter{position:relative;display:grid;grid-template-columns:30px minmax(115px,1fr);align-items:center;gap:9px;min-height:52px;padding:7px 34px 7px 8px;border:1px solid var(--line);border-radius:11px;background:linear-gradient(145deg,var(--surface-soft),var(--surface));color:var(--muted);cursor:pointer;transition:border-color .2s,transform .2s,box-shadow .2s}
        .metric-filter:hover{border-color:color-mix(in srgb,var(--green) 45%,var(--line));transform:translateY(-1px);box-shadow:0 7px 18px rgba(20,60,45,.07)}
        .metric-filter:focus-within{border-color:var(--green);box-shadow:0 0 0 3px color-mix(in srgb,var(--green) 13%,transparent)}
        .metric-filter>svg{width:30px;height:30px;padding:8px;border-radius:8px;background:color-mix(in srgb,var(--green) 10%,var(--surface));color:var(--green)}
        .metric-filter>div{min-width:0;display:flex;flex-direction:column;gap:1px}
        .metric-filter>div>small{color:var(--muted);font-size:7px;font-weight:800;letter-spacing:1px;text-transform:uppercase}
        .scope-switch{display:flex;margin-left:auto;padding:3px;background:var(--surface-soft);border-radius:9px}
        .scope-switch button{display:flex;align-items:center;gap:6px;border:0;border-radius:7px;background:transparent;color:var(--muted);padding:8px 11px;font-size:10px;font-weight:700;cursor:pointer}
        .scope-switch button.active{background:var(--green);color:#fff}
        .scope-switch button:disabled{cursor:wait;opacity:.7}
        .metric-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px}
        .metric-kpi{display:grid;grid-template-columns:42px 1fr;gap:12px;align-items:start;padding:17px;background:var(--surface);border:1px solid var(--line);border-radius:14px}
        .metric-kpi-icon{width:42px;height:42px;display:grid;place-items:center;border-radius:11px}
        .metric-kpi p{margin:0;color:var(--muted);font-size:9px;font-weight:800;letter-spacing:.8px;text-transform:uppercase}
        .metric-kpi strong{display:block;margin:4px 0 2px;font:700 25px var(--font-display);color:var(--ink)}
        .metric-kpi small{color:var(--muted);font-size:9px}
        .metric-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(300px,.8fr);gap:16px}
        .metric-panel{padding:19px;background:var(--surface);border:1px solid var(--line);border-radius:15px}
        .metric-panel-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:17px}
        .metric-panel-head h2{margin:0;font:700 14px var(--font-display)}
        .metric-panel-head span{color:var(--muted);font-size:9px}
        .daily-chart{height:230px;display:flex;align-items:flex-end;gap:5px;padding:16px 4px 24px;border-bottom:1px solid var(--line);overflow-x:auto}
        .daily-column{height:100%;min-width:18px;flex:1;display:flex;align-items:flex-end;justify-content:center;gap:2px;position:relative}
        .daily-column i{width:5px;min-height:2px;border-radius:4px 4px 1px 1px}
        .daily-column small{position:absolute;bottom:-20px;font-size:7px;color:var(--muted)}
        .chart-legend{display:flex;gap:14px;margin-top:14px;color:var(--muted);font-size:9px}
        .chart-legend i{display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:5px}
        .quality-ring{width:150px;height:150px;border-radius:50%;display:grid;place-items:center;margin:12px auto 18px;position:relative}
        .quality-ring:after{content:"";position:absolute;inset:18px;border-radius:50%;background:var(--surface)}
        .quality-ring div{position:relative;z-index:1;text-align:center}
        .quality-ring strong{display:block;font:700 28px var(--font-display)}
        .quality-ring small{font-size:8px;color:var(--muted)}
        .people-panel{grid-column:1/-1}
        .people-list{display:flex;flex-direction:column;gap:11px}
        .person-row{display:grid;grid-template-columns:170px 1fr 42px;gap:12px;align-items:center}
        .person-row b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px}
        .person-bars{height:10px;display:flex;overflow:hidden;border-radius:99px;background:var(--surface-soft)}
        .person-bars i{height:100%}
        .person-row strong{text-align:right;font-size:10px}
        .metrics-loading{min-height:300px;display:grid;place-items:center;color:var(--muted)}
        .metrics-refreshing{display:flex;align-items:center;justify-content:center;gap:8px;margin:-6px 0 14px;padding:9px;border:1px solid var(--line);border-radius:10px;background:var(--surface-soft);color:var(--green);font-size:10px;font-weight:800}
        @media(max-width:900px){.metric-kpis{grid-template-columns:1fr 1fr}.metric-grid{grid-template-columns:1fr}.people-panel{grid-column:auto}}
        @media(max-width:620px){.metrics-page{padding:25px 16px 55px}.metric-kpis{grid-template-columns:1fr}.metrics-hero{align-items:flex-start;flex-direction:column}.scope-switch{width:100%;margin-left:0}.scope-switch button{flex:1;justify-content:center}.main-nav a span{display:none}.person-row{grid-template-columns:110px 1fr 35px}}
      `}</style>
      <header className="topbar">
        <Link className="brand" href="/"><span><TimerReset size={20} /></span>jira<b>focus</b></Link>
        <nav className="main-nav" aria-label="Navegação principal">
          <Link href="/"><LayoutDashboard size={14} /><span>Dashboard</span></Link>
          <Link href="/metrics" className="active"><BarChart3 size={14} /><span>Métricas</span></Link>
          <Link href="/work"><BriefcaseBusiness size={14} /><span>Trabalho</span></Link>
        </nav>
        <div className="top-actions">
          <button className="theme-toggle" onClick={toggleTheme} aria-label={darkTheme ? "Ativar tema claro" : "Ativar tema escuro"}>{darkTheme ? <Sun size={18} /> : <Moon size={18} />}</button>
        </div>
      </header>

      <div className="metrics-page">
        <section className="metrics-hero">
          <div><p className="eyebrow">VISÃO DE PERFORMANCE</p><h1>Métricas mensais</h1><p>Entregas, qualidade e ciclos de rejeição do desenvolvimento.</p></div>
          {data?.currentSprint && <div style={{ padding: "10px 13px", borderRadius: 11, background: "var(--surface)", border: "1px solid var(--line)", textAlign: "right" }}><small style={{ display: "block", color: "var(--muted)", fontSize: 8, letterSpacing: 1 }}>SPRINT ATUAL</small><b style={{ color: "var(--green)", fontSize: 11 }}>{data.currentSprint.name}</b></div>}
        </section>

        <section className="metric-filters">
          <div className="metric-filter"><CalendarDays size={14} /><div><small>Período</small><CustomSelect variant="minimal" ariaLabel="Selecionar período" value={month} options={monthOptions()} onChange={(value) => { beginFilterChange(); setMonth(value); setSprint("all"); }} /></div></div>
          <div className="metric-filter"><Trophy size={14} /><div><small>Sprint</small><CustomSelect variant="minimal" ariaLabel="Selecionar sprint" value={sprint || data?.selectedSprintId || "all"} options={[{ value: "all", label: "Todas as sprints", description: "Consolidado do período" }, ...(data?.sprints.map((item) => ({ value: String(item.id), label: item.name, description: item.state === "active" ? "Sprint atual" : item.state === "future" ? "Sprint futura" : "Sprint encerrada" })) ?? [])]} onChange={(value) => { beginFilterChange(); setSprint(value); }} /></div></div>
          <div className="scope-switch">
            <button disabled={loading} className={scope === "individual" ? "active" : ""} onClick={() => { if (scope !== "individual") { beginFilterChange(); setScope("individual"); } }}><User size={14} /> Individual</button>
            <button disabled={loading} className={scope === "team" ? "active" : ""} onClick={() => { if (scope !== "team") { beginFilterChange(); setScope("team"); } }}><Users size={14} /> Time</button>
          </div>
        </section>

        {loading && data && <div className="metrics-refreshing" role="status" aria-live="polite"><RefreshCw className="spin" size={14} /> Atualizando métricas...</div>}
        {loading && !data ? <div className="metrics-loading"><RefreshCw className="spin" size={22} /></div> : data && <>
          <section className="metric-kpis" style={{ opacity: loading ? .55 : 1 }}>
            <MetricCard icon={<CheckCircle2 size={20} />} label="Tasks entregues" value={data.totals.delivered} detail="Transições para Done" tone="#56a675" />
            <MetricCard icon={<GitPullRequest size={20} />} label="PRs rejeitados" value={data.totals.rejectedPullRequests} detail="Revisão → To Do" tone="#e3a94b" />
            <MetricCard icon={<FlaskConical size={20} />} label="Testes rejeitados" value={data.totals.rejectedTests} detail="Em teste → To Do" tone="#df6f62" />
            <MetricCard icon={<Users size={20} />} label={scope === "team" ? "Pessoas ativas" : "Qualidade"} value={scope === "team" ? data.totals.contributors : `${data.totals.qualityRate}%`} detail={scope === "team" ? "Com eventos no período" : "Entregas sem retorno"} tone="#5b8def" />
          </section>

          <section className="metric-grid" style={{ opacity: loading ? .55 : 1 }}>
            <article className="metric-panel">
              <div className="metric-panel-head"><h2>Evolução no mês</h2><span>Eventos por dia</span></div>
              {data.daily.length ? <div className="daily-chart">
                {data.daily.map((day) => {
                  const total = day.delivered + day.rejectedPullRequests + day.rejectedTests;
                  return <div className="daily-column" key={day.date} title={`${day.date}: ${total} eventos`}>
                    <i style={{ height: `${(day.delivered / maxDaily) * 100}%`, background: "#56a675" }} />
                    <i style={{ height: `${(day.rejectedPullRequests / maxDaily) * 100}%`, background: "#e3a94b" }} />
                    <i style={{ height: `${(day.rejectedTests / maxDaily) * 100}%`, background: "#df6f62" }} />
                    <small>{day.date.slice(-2)}</small>
                  </div>;
                })}
              </div> : <div className="metrics-loading" style={{ minHeight: 230 }}>Nenhum evento no período selecionado.</div>}
              <div className="chart-legend"><span><i style={{ background: "#56a675" }} />Entregues</span><span><i style={{ background: "#e3a94b" }} />PR rejeitado</span><span><i style={{ background: "#df6f62" }} />Teste rejeitado</span></div>
            </article>

            <article className="metric-panel">
              <div className="metric-panel-head"><h2>Índice de qualidade</h2><span>Resultado do período</span></div>
              <div className="quality-ring" style={{ background: `conic-gradient(#56a675 ${data.totals.qualityRate}%, var(--surface-soft) 0)` }}><div><strong>{data.totals.qualityRate}%</strong><small>ENTREGAS LÍQUIDAS</small></div></div>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 10, lineHeight: 1.55, textAlign: "center" }}>Proporção de entregas em relação a entregas e retornos para correção.</p>
            </article>

            <article className="metric-panel people-panel">
              <div className="metric-panel-head"><h2>{scope === "team" ? "Performance do time" : "Resumo individual"}</h2><span>{data.people.length} {data.people.length === 1 ? "pessoa" : "pessoas"}</span></div>
              {data.people.length ? <div className="people-list">{data.people.map((person) => {
                const total = person.delivered + person.rejectedPullRequests + person.rejectedTests;
                return <div className="person-row" key={person.name}>
                  <b title={person.name}>{person.name}</b>
                  <div className="person-bars" title={`${person.delivered} entregues · ${person.rejectedPullRequests} PRs rejeitados · ${person.rejectedTests} testes rejeitados`}>
                    <i style={{ width: `${(person.delivered / maxPerson) * 100}%`, background: "#56a675" }} />
                    <i style={{ width: `${(person.rejectedPullRequests / maxPerson) * 100}%`, background: "#e3a94b" }} />
                    <i style={{ width: `${(person.rejectedTests / maxPerson) * 100}%`, background: "#df6f62" }} />
                  </div>
                  <strong>{total}</strong>
                </div>;
              })}</div> : <p className="empty-small">Nenhuma atividade encontrada.</p>}
            </article>
          </section>
        </>}
      </div>

      <footer style={{ padding: "22px 20px 30px", borderTop: "1px solid var(--line)", color: "var(--muted)", fontSize: 10, textAlign: "center" }}>Desenvolvido por <a href="https://douglaspaiani.com.br" target="_blank" rel="noopener noreferrer" style={{ color: "var(--green)", fontWeight: 800, textDecoration: "none" }}>Douglas Paiani</a></footer>
    </main>
  );
}
