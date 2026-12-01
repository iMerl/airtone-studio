import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, Coins, Globe, Loader2, LogOut, Mail, RefreshCw, Save, ShieldCheck, User } from "lucide-react";
import { WORKPLACE_ENVIRONMENTS } from "@airtone/shared";
import type { DistributionProfileDto } from "@airtone/shared";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useDistribution, useDistributionErrorMessage } from "@/contexts/DistributionContext";
import { useToast } from "@/components/ui/toast";

type Tr = (k: string, o?: any) => string;

const INPUT = "w-full rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm disabled:opacity-50";

export function AccountPage(): React.ReactElement {
  const { account, loading, api } = useDistribution();
  const errText = useDistributionErrorMessage();
  const { t } = useTranslation(["distribution", "common"]);
  const tr = t as unknown as Tr;
  const toast = useToast();
  const { needKey } = useApiKey();

  const [baseUrl, setBaseUrl] = useState<string>(WORKPLACE_ENVIRONMENTS[0].base_url);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const [otpTicket, setOtpTicket] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);

  const [profile, setProfile] = useState<DistributionProfileDto | null>(null);
  const [nickname, setNickname] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const loadProfile = useCallback(async (): Promise<void> => {
    if (!account?.connected) return;
    setProfileLoading(true);
    setProfileErr(null);
    try {
      const p = await api.profile();
      setProfile(p);
      setNickname(p.nickname ?? "");
    } catch (e) {
      // 读取失败时保留会话昵称兜底，同时给出可见提示与重试入口
      setProfileErr(errText(e));
    } finally {
      setProfileLoading(false);
    }
  }, [api, account?.connected, errText]);

  useEffect(() => {
    if (!account?.connected) { setProfile(null); setNickname(""); setProfileErr(null); return; }
    // 先用本地会话缓存的昵称兜底，上游资料接口失败时仍可正常展示
    setNickname(account.nickname ?? "");
    void loadProfile();
  }, [account?.connected, account?.nickname, loadProfile]);

  async function saveProfile(): Promise<void> {
    const name = nickname.trim();
    if (!name || savingProfile) return;
    setSavingProfile(true);
    try {
      const p = await api.updateProfile({ nickname: name });
      setProfile(p);
      setNickname(p.nickname ?? name);
      toast.success({ title: tr("account.profile_saved") });
    } catch (e) {
      toast.error({ title: tr("account.profile_save_failed"), description: errText(e) });
    } finally {
      setSavingProfile(false);
    }
  }

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setInterval(() => setResendIn(v => (v <= 1 ? 0 : v - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  async function doLogin(): Promise<void> {
    setBusy(true);
    setFormErr(null);
    try {
      const r = await api.login({ base_url: baseUrl, email: email.trim(), password });
      if (r.needs_otp && r.otp_ticket) {
        setOtpTicket(r.otp_ticket);
        setResendIn(r.resend_after ?? 60);
        toast.info({ title: tr("account.otp_sent_title"), description: tr("account.otp_sent_desc") });
      } else {
        toast.success({ title: tr("account.connected_title") });
      }
    } catch (e) {
      setFormErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function doVerify(): Promise<void> {
    if (!otpTicket) return;
    setBusy(true);
    setFormErr(null);
    try {
      await api.verifyOtp({ otp_ticket: otpTicket, code: code.trim() });
      setOtpTicket(null);
      setCode("");
      setPassword("");
      toast.success({ title: tr("account.connected_title") });
    } catch (e) {
      setFormErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function doResend(): Promise<void> {
    if (!otpTicket) return;
    setBusy(true);
    setFormErr(null);
    try {
      await api.resendCode({ email: email.trim(), base_url: baseUrl });
      setResendIn(60);
      toast.info({ title: tr("account.otp_resent_title") });
    } catch (e) {
      setFormErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function doLogout(): Promise<void> {
    setBusy(true);
    try {
      await api.logout();
      setOtpTicket(null);
      setPassword("");
      setCode("");
      toast.info({ title: tr("account.disconnected_title") });
    } catch (e) {
      setFormErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  /** 令牌剩余时长文案（上游令牌有效期 24 小时）。 */
  const expiresAt = account?.token_expire_at ? Date.parse(account.token_expire_at) : NaN;
  const remainingMs = Number.isFinite(expiresAt) ? expiresAt - Date.now() : NaN;
  function expiresLabel(ms: number): string {
    if (ms <= 0) return tr("account.expires_expired");
    const totalMin = Math.max(1, Math.floor(ms / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return h > 0 ? tr("account.expires_left_h", { h, m }) : tr("account.expires_left_m", { m });
  }

  if (needKey) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <div className="panel p-6 flex items-start gap-3">
          <AlertCircle size={18} style={{ color: "var(--warning)" }} className="mt-0.5 shrink-0" />
          <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{tr("account.need_api_key")}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative">
          <span className="chip chip-accent">{tr("account.title_en")}</span>
          <h1 className="mt-3 text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{tr("account.title_zh")}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{tr("account.subtitle")}</p>
        </div>
      </section>

      {loading ? (
        <section className="panel p-6 flex items-center gap-3 text-sm" style={{ color: "var(--fg-muted)" }}>
          <Loader2 size={16} className="animate-spin" /> {tr("common:status.loading")}
        </section>
      ) : account?.connected ? (
        <>
          <section className="panel">
            <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
              <User size={15} style={{ color: "var(--accent)" }} />
              <span className="label-mono">{tr("account.profile_heading")}</span>
            </div>
            <div className="space-y-5 p-6">
              {profileErr ? (
                <div className="flex flex-wrap items-center gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
                  <AlertCircle size={15} style={{ color: "#ef4444" }} className="shrink-0" />
                  <span className="min-w-0 flex-1 text-sm" style={{ color: "var(--fg-secondary)" }}>
                    {tr("account.profile_load_failed")} · {profileErr}
                  </span>
                  <button className="btn-ghost shrink-0 !px-2 !py-1 text-xs" disabled={profileLoading} onClick={() => void loadProfile()}>
                    {profileLoading ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} {tr("account.retry")}
                  </button>
                </div>
              ) : null}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="block">
                  <span className="label-mono">{tr("account.email")}</span>
                  <input className={INPUT + " mt-1.5"} style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
                    value={profile?.email ?? account.email ?? ""} disabled />
                </label>
                <label className="block">
                  <span className="label-mono">{tr("account.nickname")}</span>
                  <div className="mt-1.5 flex gap-2">
                    <input className={INPUT} style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
                      value={nickname} disabled={savingProfile} maxLength={64}
                      onChange={e => setNickname(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter") void saveProfile(); }} />
                    <button className="btn-primary shrink-0" disabled={savingProfile || !nickname.trim() || nickname.trim() === (profile?.nickname ?? "")}
                      onClick={() => void saveProfile()}>
                      {savingProfile ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} {tr("account.save")}
                    </button>
                  </div>
                </label>
              </div>
              {profile ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <QuotaCard icon={Coins} label={tr("account.release_quota")} value={profile.release_quota} color="var(--accent)" />
                  <QuotaCard icon={Globe} label={tr("account.distribution_quota")} value={profile.distribution_quota} color="var(--info)" />
                </div>
              ) : null}
            </div>
          </section>

          <section className="panel">
            <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
              <CheckCircle2 size={16} style={{ color: "var(--success)" }} />
              <span className="label-mono">{tr("account.connection")}</span>
              <span className="chip" style={{ borderColor: "rgba(34,197,94,0.5)", color: "#16a34a" }}>{tr("account.connected")}</span>
            </div>
            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 p-6 sm:grid-cols-2">
              <Field icon={Mail} label={tr("account.email")} value={account.email ?? "—"} />
              <Field icon={User} label={tr("account.nickname")} value={account.nickname ?? "—"} />
              <Field icon={ShieldCheck} label={tr("account.role")} value={account.role ?? "—"} />
              <Field icon={ShieldCheck} label={tr("account.env")} value={account.base_url} />
              <Field icon={ShieldCheck} label={tr("account.expires")}
                value={account.token_expire_at
                  ? `${new Date(account.token_expire_at).toLocaleString()}${Number.isFinite(remainingMs) ? ` · ${expiresLabel(remainingMs)}` : ""}`
                  : "—"} />
            </dl>
            {/* distributor 角色无法创建发行 */}
            {account.role === "distributor" ? (
              <div className="mx-6 mb-4 flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--accent-weak)" }}>
                <AlertCircle size={15} style={{ color: "var(--accent)" }} className="mt-0.5 shrink-0" />
                <div className="text-xs" style={{ color: "var(--fg-secondary)" }}>{tr("account.role_distributor_hint")}</div>
              </div>
            ) : null}
            <div className="flex justify-end border-t px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
              <button className="btn-ghost" disabled={busy} onClick={() => void doLogout()}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />} {tr("account.disconnect")}
              </button>
            </div>
          </section>
        </>
      ) : (
        <section className="panel">
          <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
            <ShieldCheck size={16} style={{ color: "var(--accent)" }} />
            <span className="label-mono">{tr("account.connect_label")}</span>
          </div>

          {formErr ? (
            <div className="mx-6 mt-5 flex items-start gap-3 rounded-md border px-4 py-3" style={{ borderColor: "rgba(239,68,68,0.45)", backgroundColor: "rgba(239,68,68,0.07)" }}>
              <AlertCircle size={15} style={{ color: "#ef4444" }} className="mt-0.5 shrink-0" />
              <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{formErr}</div>
            </div>
          ) : null}

          <div className="space-y-4 p-6">
            <label className="block">
              <span className="label-mono">{tr("account.env_label")}</span>
              <select
                className={INPUT + " mt-1.5"}
                style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
                value={baseUrl}
                disabled={busy || !!otpTicket}
                onChange={e => setBaseUrl(e.target.value)}
              >
                {WORKPLACE_ENVIRONMENTS.map(env => (
                  <option key={env.key} value={env.base_url}>{tr(`account.env_${env.key}`)} · {env.base_url}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="label-mono">{tr("account.email")}</span>
              <input
                type="email"
                autoComplete="username"
                className={INPUT + " mt-1.5"}
                style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
                value={email}
                disabled={busy || !!otpTicket}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>

            {otpTicket ? (
              <label className="block">
                <span className="label-mono">{tr("account.otp_code")}</span>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className={INPUT + " mt-1.5 tracking-[0.4em]"}
                  style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
                  value={code}
                  disabled={busy}
                  onChange={e => setCode(e.target.value.replace(/\s/g, ""))}
                  placeholder="------"
                />
                <span className="mt-1.5 block text-xs" style={{ color: "var(--fg-muted)" }}>{tr("account.otp_hint")}</span>
              </label>
            ) : (
              <label className="block">
                <span className="label-mono">{tr("account.password")}</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  className={INPUT + " mt-1.5"}
                  style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}
                  value={password}
                  disabled={busy}
                  onChange={e => setPassword(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") void doLogin(); }}
                />
              </label>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
            {otpTicket ? (
              <button
                className="btn-ghost"
                disabled={busy || resendIn > 0}
                onClick={() => void doResend()}
              >
                {resendIn > 0 ? tr("account.resend_in", { s: resendIn }) : tr("account.resend")}
              </button>
            ) : <span />}
            <div className="flex items-center gap-2">
              {otpTicket ? (
                <>
                  <button className="btn-ghost" disabled={busy} onClick={() => { setOtpTicket(null); setCode(""); setFormErr(null); }}>
                    {tr("account.back")}
                  </button>
                  <button className="btn-primary" disabled={busy || !code.trim()} onClick={() => void doVerify()}>
                    {busy ? <Loader2 size={14} className="animate-spin" /> : null} {tr("account.verify")}
                  </button>
                </>
              ) : (
                <button className="btn-primary" disabled={busy || !email.trim() || !password} onClick={() => void doLogin()}>
                  {busy ? <Loader2 size={14} className="animate-spin" /> : null} {tr("account.connect")}
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function QuotaCard({ icon: Icon, label, value, color }: { icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>; label: string; value: number; color: string }): React.ReactElement {
  return (
    <div className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
      <div className="flex items-center gap-2">
        <Icon size={14} style={{ color }} />
        <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{label}</span>
      </div>
      <div className="mt-2 text-2xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{value.toLocaleString()}</div>
    </div>
  );
}

function Field({ icon: Icon, label, value }: { icon: React.ComponentType<{ size?: number; style?: React.CSSProperties; className?: string }>; label: string; value: string }): React.ReactElement {
  return (
    <div className="flex items-start gap-3">
      <Icon size={15} style={{ color: "var(--fg-muted)" }} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <dt className="label-mono">{label}</dt>
        <dd className="mt-0.5 truncate text-sm" style={{ color: "var(--fg-primary)" }}>{value}</dd>
      </div>
    </div>
  );
}
