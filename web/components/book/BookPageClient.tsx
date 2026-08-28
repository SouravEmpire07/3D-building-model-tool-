"use client";

import { useState, useMemo, useEffect, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import Turnstile from "@/components/forms/Turnstile";
import { getDeviceId } from "@/lib/device-id";

// ─── Design tokens ────────────────────────────────────────────────────────────

const N = {
  ink:        "#16130F",
  paper:      "#F6F3ED",
  surface:    "#FFFFFF",
  n50:        "#F1EDE6",
  n100:       "#E6E1D8",
  n200:       "#D5CFC4",
  n300:       "#BBB5A8",
  n400:       "#948D7F",
  n500:       "#6F685B",
  n600:       "#524C42",
  n700:       "#36322B",
  forest:     "#35898D",
  forestDeep: "#235E62",
  forest700:  "#1B4A4D",
  indianRed:  "#9F2E19",
  indian700:  "#7C2413",
  pickleRed:  "#891311",
  brickGrey:  "#B5B1A7",
} as const;

const DISPLAY = "'Barlow Semi Condensed', 'DIN Condensed', sans-serif";
const BODY    = "'Poppins', system-ui, sans-serif";
const SPECTRUM = `linear-gradient(90deg, ${N.brickGrey} 0%, ${N.indianRed} 38%, ${N.pickleRed} 66%, ${N.forest} 100%)`;
const CAPTCHA_REQUIRED = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

// ─── Calendar constants ───────────────────────────────────────────────────────

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DOWS   = ["Mo","Tu","We","Th","Fr","Sa","Su"];
const OPEN_DAYS = new Set([0, 5, 6]); // Sun, Fri, Sat (JS getDay())

// Hourly slots 9 AM – 4 PM (visits ~1h, site closes 5 PM)
const SLOTS = Array.from({ length: 8 }, (_, i) => {
  const h = i + 9;
  const period = h < 12 ? "AM" : "PM";
  const h12    = h === 12 ? 12 : h > 12 ? h - 12 : h;
  return { value: String(h).padStart(2, "0") + ":00", label: `${h12}:00 ${period}` };
});

// ─── Inline check icon (lucide-free — PDIM bans component libs) ────────────────

function CheckIcon({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function fmtDate(d: Date): string {
  const dow = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][d.getDay()];
  return `${dow}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
}

function sameDay(a: Date | null, b: Date): boolean {
  if (!a) return false;
  return a.getFullYear() === b.getFullYear() &&
         a.getMonth() === b.getMonth() &&
         a.getDate() === b.getDate();
}

function toISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

// ─── Mini calendar ────────────────────────────────────────────────────────────

function Calendar({
  selDate, onPick,
}: {
  selDate: Date | null;
  onPick: (d: Date) => void;
}) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [view, setView] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const canPrev = view.getFullYear() === today.getFullYear() && view.getMonth() === today.getMonth();

  function buildGrid() {
    const firstDay  = new Date(view.getFullYear(), view.getMonth(), 1);
    const leadEmpty = (firstDay.getDay() + 6) % 7; // Monday-first offset
    const daysInMonth = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    return { leadEmpty, daysInMonth };
  }

  const { leadEmpty, daysInMonth } = buildGrid();

  return (
    <div style={{
      background: N.surface,
      border: `1px solid ${N.n200}`,
      borderRadius: "10px",
      padding: "16px",
      boxShadow: "0 1px 2px rgba(22,19,15,.06), 0 1px 3px rgba(22,19,15,.08)",
    }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
        <span style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: "17px", color: "#898378" }}>
          {MONTHS[view.getMonth()]} {view.getFullYear()}
        </span>
        <div style={{ display: "flex", gap: "6px" }}>
          {(["prev","next"] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              disabled={dir === "prev" && canPrev}
              onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + (dir === "next" ? 1 : -1), 1))}
              style={{
                width: "32px", height: "32px", borderRadius: "8px",
                border: `1px solid ${N.n200}`, background: N.surface,
                cursor: (dir === "prev" && canPrev) ? "default" : "pointer",
                fontSize: "15px", color: N.ink, lineHeight: 1,
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                opacity: (dir === "prev" && canPrev) ? 0.3 : 1,
                transition: "border-color .15s, color .15s",
              }}
            >
              {dir === "prev" ? "‹" : "›"}
            </button>
          ))}
        </div>
      </div>

      {/* Day-of-week headers */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "3px" }}>
        {DOWS.map((d, i) => (
          <span key={d} style={{
            textAlign: "center", fontSize: "10px", letterSpacing: ".1em",
            color: i >= 4 ? N.forestDeep : N.n400,
            fontWeight: i >= 4 ? 700 : 500,
            textTransform: "uppercase", padding: "6px 0", display: "block",
          }}>
            {d}
          </span>
        ))}

        {/* Empty lead cells */}
        {Array.from({ length: leadEmpty }).map((_, i) => (
          <span key={`e${i}`} />
        ))}

        {/* Day cells */}
        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((n) => {
          const d = new Date(view.getFullYear(), view.getMonth(), n);
          const isOpen = OPEN_DAYS.has(d.getDay()) && d >= today;
          const isSel  = sameDay(selDate, d);
          return (
            <button
              key={n}
              type="button"
              disabled={!isOpen}
              onClick={() => onPick(d)}
              style={{
                aspectRatio: "1",
                border: "none",
                borderRadius: "8px",
                fontFamily: BODY,
                fontSize: "14px",
                fontWeight: isSel ? 600 : isOpen ? 600 : 400,
                color: isSel ? "#fff" : isOpen ? N.forestDeep : N.n300,
                background: isSel
                  ? N.forestDeep
                  : isOpen
                  ? `color-mix(in srgb, ${N.forest} 9%, transparent)`
                  : "none",
                cursor: isOpen ? "pointer" : "default",
                display: "flex", alignItems: "center", justifyContent: "center",
                position: "relative",
                boxShadow: isSel ? "0 4px 12px rgba(22,19,15,.08)" : "none",
                transition: "background .12s, color .12s",
              }}
            >
              {n}
              {isOpen && (
                <span style={{
                  position: "absolute", bottom: "5px", left: "50%", transform: "translateX(-50%)",
                  width: "4px", height: "4px", borderRadius: "50%",
                  background: isSel ? "#fff" : N.forest,
                  display: "block",
                }} />
              )}
            </button>
          );
        })}
      </div>

      {/* Footer hint */}
      <div style={{ marginTop: "10px", fontSize: "12px", color: N.n500, display: "flex", alignItems: "center", gap: "7px" }}>
        <span style={{ width: "9px", height: "9px", borderRadius: "50%", background: N.forest, display: "inline-block", flexShrink: 0 }} />
        Visits run Friday – Sunday only
      </div>
    </div>
  );
}

// ─── Slot grid ────────────────────────────────────────────────────────────────

function SlotGrid({
  selDate, selTime, onPick,
}: {
  selDate: Date | null;
  selTime: string;
  onPick: (t: string) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px", opacity: selDate ? 1 : 0.45, pointerEvents: selDate ? "auto" : "none" }}>
      <span style={{ fontFamily: BODY, fontWeight: 500, fontSize: "14px", color: N.n600 }}>
        {selDate ? fmtDate(selDate) : "Pick a date first"}
      </span>
      <div className="slot-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px" }}>
        {SLOTS.map((s) => {
          const isSel = s.value === selTime;
          return (
            <button
              key={s.value}
              type="button"
              disabled={!selDate}
              onClick={() => onPick(s.value)}
              style={{
                fontFamily: BODY, fontSize: "14px", fontWeight: isSel ? 500 : 400,
                padding: "11px 8px", textAlign: "center",
                border: `1px solid ${isSel ? N.forestDeep : N.n300}`,
                borderRadius: "4px",
                background: isSel ? N.forestDeep : N.surface,
                color: isSel ? "#fff" : N.ink,
                cursor: selDate ? "pointer" : "default",
                transition: "all .13s",
              }}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      <span style={{ fontFamily: BODY, fontSize: "12px", color: N.n500 }}>
        All visits start on the hour · 9 AM – 5 PM
      </span>
    </div>
  );
}

// ─── Transport choice card ────────────────────────────────────────────────────

function TransportCard({
  checked, title, desc, onSelect,
}: {
  checked: boolean; title: string; desc: string; onSelect: () => void;
}) {
  return (
    <label
      onClick={onSelect}
      style={{
        position: "relative", cursor: "pointer",
        background: checked ? `color-mix(in srgb, ${N.forest} 5%, #fff)` : N.surface,
        border: `1px solid ${checked ? N.forestDeep : N.n300}`,
        borderRadius: "10px",
        padding: "18px 18px 16px",
        display: "flex", flexDirection: "column", gap: "5px",
        boxShadow: checked ? `0 0 0 1px ${N.forestDeep}, 0 1px 2px rgba(22,19,15,.06)` : "none",
        transition: "border-color .15s, box-shadow .15s, background .15s",
      }}
    >
      <input type="radio" style={{ position: "absolute", opacity: 0, width: 0, height: 0 }} readOnly checked={checked} />
      <span style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: "17px", display: "flex", alignItems: "center", gap: "9px" }}>
        <span style={{
          width: "18px", height: "18px", borderRadius: "50%",
          border: `2px solid ${checked ? N.forestDeep : N.n300}`,
          flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
          transition: "border-color .15s",
        }}>
          {checked && <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: N.forestDeep, display: "block" }} />}
        </span>
        {title}
      </span>
      <span style={{ fontFamily: BODY, fontSize: "13px", color: N.n500, lineHeight: 1.5 }}>{desc}</span>
    </label>
  );
}

// ─── Field components ─────────────────────────────────────────────────────────

function FieldLabel({ children, optional, disabled }: { children: React.ReactNode; optional?: boolean; disabled?: boolean }) {
  return (
    <label style={{ fontFamily: BODY, fontWeight: 500, fontSize: "14px", color: disabled ? N.n400 : N.n600 }}>
      {children}
      {optional && <span style={{ fontWeight: 300, color: N.n400 }}> — optional</span>}
    </label>
  );
}

function FieldErr({ msg }: { msg?: string }) {
  if (!msg) return null;
  return <span style={{ fontFamily: BODY, fontSize: "12px", color: N.indianRed, display: "block" }}>{msg}</span>;
}

function NavaInput({
  value, onChange, placeholder, type = "text", inputMode, maxLength, disabled, hasError, autoComplete,
}: {
  value: string; onChange: (v: string) => void; placeholder?: string;
  type?: string; inputMode?: React.InputHTMLAttributes<HTMLInputElement>["inputMode"];
  maxLength?: number; disabled?: boolean; hasError?: boolean; autoComplete?: string;
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      type={type}
      inputMode={inputMode}
      maxLength={maxLength}
      disabled={disabled}
      autoComplete={autoComplete}
      style={{
        fontFamily: BODY, fontSize: "17px", fontWeight: 300,
        color: disabled ? N.n400 : N.ink,
        background: disabled ? N.n50 : N.surface,
        border: `1px solid ${hasError ? N.indianRed : N.n300}`,
        borderRadius: "4px",
        padding: "13px 15px", width: "100%",
        outline: "none",
        cursor: disabled ? "not-allowed" : "text",
        opacity: disabled ? 0.45 : 1,
        boxSizing: "border-box",
        transition: "border-color .15s, box-shadow .15s",
      }}
      onFocus={(e) => {
        if (disabled) return;
        e.currentTarget.style.borderColor = N.forest;
        e.currentTarget.style.boxShadow = `0 0 0 3px color-mix(in srgb, ${N.forest} 30%, transparent)`;
      }}
      onBlur={(e) => {
        e.currentTarget.style.borderColor = hasError ? N.indianRed : N.n300;
        e.currentTarget.style.boxShadow = "none";
      }}
    />
  );
}

// ─── Step label ───────────────────────────────────────────────────────────────

function StepLabel({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 style={{
      fontFamily: DISPLAY, fontWeight: 700, fontSize: "22px", color: "#898378",
      display: "flex", alignItems: "center", gap: "12px", margin: "0 0 21px",
    }}>
      <span style={{
        width: "30px", height: "30px", borderRadius: "50%",
        background: N.forestDeep, color: "#fff",
        fontSize: "15px", fontWeight: 600,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0,
      }}>
        {n}
      </span>
      {children}
    </h2>
  );
}

// ─── Confirmation summary card ─────────────────────────────────────────────────

function SumCard({ rows }: { rows: { k: string; v: string }[] }) {
  return (
    <div style={{
      background: N.surface,
      border: `1px solid ${N.n200}`,
      borderRadius: "10px",
      boxShadow: "0 1px 2px rgba(22,19,15,.06), 0 1px 3px rgba(22,19,15,.08)",
      overflow: "hidden",
      marginBottom: "21px",
    }}>
      <div style={{ height: "5px", background: SPECTRUM }} />
      <div style={{ padding: "8px 24px" }}>
        {rows.map(({ k, v }, i) => (
          <div key={k} style={{
            display: "flex", justifyContent: "space-between", alignItems: "baseline",
            gap: "20px", padding: "13px 0",
            borderBottom: i < rows.length - 1 ? `1px solid ${N.n100}` : "none",
          }}>
            <span style={{ fontFamily: BODY, fontSize: "11px", letterSpacing: ".13em", textTransform: "uppercase", color: N.n500, flexShrink: 0 }}>{k}</span>
            <span style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: "17px", color: "#898378", textAlign: "right" }}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Booking form (full inline, right pane) ───────────────────────────────────

interface FormState {
  name: string; phone: string; email: string;
  landmark: string; ownTransport: boolean;
  selDate: Date | null; selTime: string;
}

function BookingForm({ brandName, projectSlug, plotIdentifier, onSuccess }: {
  brandName: string;
  projectSlug?: string;
  plotIdentifier?: string;
  onSuccess: (s: { name: string; phone: string; email: string; when: string; transport: string; pickup: string }) => void;
}) {
  const [form, setForm] = useState<FormState>({
    name: "", phone: "", email: "",
    landmark: "", ownTransport: false,
    selDate: null, selTime: "",
  });
  const [errs, setErrs]     = useState<Record<string, string>>({});
  const [apiErr, setApiErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const deviceIdRef = useRef<string>("");

  useEffect(() => {
    getDeviceId().then((id) => { deviceIdRef.current = id; });
  }, []);

  function set<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm((p) => ({ ...p, [k]: v }));
    setErrs((p) => ({ ...p, [k as string]: "" }));
  }

  function validate() {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2)                                        e.name     = "Please enter your full name";
    if (!/^\d{10}$/.test(form.phone))                                        e.phone    = "Enter a valid 10-digit phone number";
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))       e.email    = "That email doesn't look right";
    if (!form.ownTransport && form.landmark.trim().length < 2)              e.landmark = "Tell us where to pick you up";
    if (!form.selDate || !form.selTime)                                      e.when     = "Choose a date and a time slot";
    setErrs(e);
    return Object.keys(e).length === 0;
  }

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setApiErr("");
    if (!validate()) {
      const firstErrId = Object.keys(errs)[0];
      document.getElementById(`field-${firstErrId}`)?.querySelector("input")?.focus();
      return;
    }
    if (CAPTCHA_REQUIRED && !captchaToken) {
      setApiErr("Please complete the verification check below.");
      return;
    }
    setLoading(true);
    const notes = form.ownTransport
      ? "Arriving in own vehicle — no pickup needed."
      : `Pickup requested from: ${form.landmark.trim()}`;
    try {
      const res = await fetch("/api/public/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          phone: form.phone,
          email: form.email.trim() || undefined,
          date: toISO(form.selDate!),
          time: form.selTime,
          ownTransport: form.ownTransport,
          notes,
          project: projectSlug || undefined,
          plot: plotIdentifier || undefined,
          device_id: deviceIdRef.current,
          captcha_token: captchaToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setApiErr(data.error ?? "Booking failed. Please try again."); return; }
      const slot = SLOTS.find((s) => s.value === form.selTime);
      const when = `${fmtDate(form.selDate!)} · ${slot?.label ?? form.selTime}`;
      onSuccess({
        name: form.name.trim(),
        phone: form.phone,
        email: form.email.trim(),
        when,
        transport: form.ownTransport ? "Own transport" : `${brandName} pickup`,
        pickup: form.landmark.trim(),
      });
    } catch {
      setApiErr("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate style={{ width: "100%", maxWidth: "620px" }}>

      {/* ── Selected-plot context (carried from the plot detail page) ────── */}
      {plotIdentifier && (
        <div style={{
          display: "flex", alignItems: "center", gap: "10px",
          padding: "12px 16px", marginBottom: "4px",
          background: `color-mix(in srgb, ${N.forest} 8%, #fff)`,
          border: `1px solid color-mix(in srgb, ${N.forest} 30%, transparent)`,
          borderRadius: "10px",
        }}>
          <span style={{
            width: "8px", height: "8px", borderRadius: "50%",
            background: N.forestDeep, flexShrink: 0,
          }} />
          <span style={{ fontFamily: BODY, fontSize: "13px", color: N.n600 }}>
            Enquiring about <strong style={{ color: N.ink, fontWeight: 600 }}>Plot {plotIdentifier}</strong>
            {projectSlug ? ` — we'll attach it to your visit.` : "."}
          </span>
        </div>
      )}

      {/* ── Section 1: Your details ─────────────────────────────────────── */}
      <section style={{ padding: "34px 0", borderBottom: `1px solid ${N.n200}`, paddingTop: "8px" }}>
        <StepLabel n={1}>Your details</StepLabel>
        <div className="fgrid">

          {/* Name – full width */}
          <div id="field-name" className="fgrid-span2" style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
            <FieldLabel>Full name</FieldLabel>
            <NavaInput
              value={form.name}
              onChange={(v) => set("name", v)}
              placeholder="e.g. Priya Raghavan"
              autoComplete="name"
              hasError={!!errs.name}
            />
            <FieldErr msg={errs.name} />
          </div>

          {/* Phone */}
          <div id="field-phone" style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
            <FieldLabel>Phone</FieldLabel>
            <NavaInput
              value={form.phone}
              onChange={(v) => set("phone", v.replace(/\D/g, "").slice(0, 10))}
              placeholder="+91 98XXX XXXXX"
              inputMode="numeric"
              maxLength={10}
              autoComplete="tel"
              hasError={!!errs.phone}
            />
            <FieldErr msg={errs.phone} />
          </div>

          {/* Email */}
          <div id="field-email" style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
            <FieldLabel optional>Email</FieldLabel>
            <NavaInput
              value={form.email}
              onChange={(v) => set("email", v)}
              placeholder="you@example.com"
              type="email"
              autoComplete="email"
              hasError={!!errs.email}
            />
            <FieldErr msg={errs.email} />
          </div>

        </div>
      </section>

      {/* ── Section 2: Getting there ─────────────────────────────────────── */}
      <section style={{ padding: "34px 0", borderBottom: `1px solid ${N.n200}` }}>
        <StepLabel n={2}>Getting there</StepLabel>

        <div className="choicegrid">
          <TransportCard
            checked={!form.ownTransport}
            title={`${brandName} pickup`}
            desc="We pick you up and drop you back — tell us where to find you."
            onSelect={() => set("ownTransport", false)}
          />
          <TransportCard
            checked={form.ownTransport}
            title="Own transport"
            desc="You'll drive down yourself. We'll send you a location pin."
            onSelect={() => set("ownTransport", true)}
          />
        </div>

        <div
          id="field-landmark"
          style={{ marginTop: "18px", display: "flex", flexDirection: "column", gap: "7px", opacity: form.ownTransport ? 0.45 : 1, transition: "opacity .2s" }}
        >
          <FieldLabel disabled={form.ownTransport}>Preferred pickup point</FieldLabel>
          <NavaInput
            value={form.landmark}
            onChange={(v) => set("landmark", v)}
            placeholder="Nearest landmark — e.g. Kengeri Metro Station"
            disabled={form.ownTransport}
            hasError={!!errs.landmark}
          />
          <span style={{ fontFamily: BODY, fontSize: "12px", color: N.n500 }}>
            {form.ownTransport
              ? "Not needed — you're coming by your own transport."
              : "We use this to plan the pickup route."}
          </span>
          <FieldErr msg={errs.landmark} />
        </div>
      </section>

      {/* ── Section 3: Date & time ────────────────────────────────────────── */}
      <section style={{ padding: "34px 0", borderBottom: `1px solid ${N.n200}` }}>
        <StepLabel n={3}>Pick a date &amp; time</StepLabel>

        <div className="whenwrap">
          <Calendar
            selDate={form.selDate}
            onPick={(d) => { set("selDate", d); set("selTime", ""); }}
          />
          <SlotGrid
            selDate={form.selDate}
            selTime={form.selTime}
            onPick={(t) => set("selTime", t)}
          />
        </div>

        {errs.when && (
          <div style={{ marginTop: "8px" }}>
            <FieldErr msg={errs.when} />
          </div>
        )}
      </section>

      {/* ── API error ─────────────────────────────────────────────────────── */}
      {apiErr && (
        <div style={{
          marginTop: "21px",
          padding: "10px 13px", borderRadius: "4px",
          background: `${N.indianRed}12`, border: `1px solid ${N.indianRed}30`,
        }}>
          <p style={{ fontFamily: BODY, fontSize: "13px", color: N.indianRed, margin: 0 }}>{apiErr}</p>
        </div>
      )}

      {/* ── Anti-spam verification ────────────────────────────────────────── */}
      <div style={{ paddingTop: "21px" }}>
        <Turnstile onToken={setCaptchaToken} />
      </div>

      {/* ── Submit ────────────────────────────────────────────────────────── */}
      <div style={{ padding: "21px 0 13px", display: "flex", flexDirection: "column", gap: "13px" }}>
        <button
          type="submit"
          disabled={loading || (CAPTCHA_REQUIRED && !captchaToken)}
          style={{
            fontFamily: BODY, fontWeight: 500, fontSize: "17px",
            letterSpacing: "0.02em",
            width: "100%", padding: "16px 34px",
            background: loading ? N.n300 : N.forestDeep,
            color: "#fff", border: "none", borderRadius: "4px",
            cursor: loading ? "not-allowed" : "pointer",
            display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
            transition: "background .18s, box-shadow .18s",
          }}
          onMouseEnter={(e) => { if (!loading) e.currentTarget.style.background = N.forest700; }}
          onMouseLeave={(e) => { if (!loading) e.currentTarget.style.background = loading ? N.n300 : N.forestDeep; }}
        >
          {loading
            ? <span style={{
                display: "inline-block", width: "18px", height: "18px", borderRadius: "50%",
                border: "2px solid rgba(255,255,255,0.35)", borderTopColor: "#fff",
                animation: "nava-spin 0.7s linear infinite",
              }} />
            : "Confirm my visit"
          }
        </button>
        <span style={{ fontFamily: BODY, fontSize: "12px", color: N.n500, textAlign: "center" }}>
          No payment needed — this only reserves your slot.
        </span>
      </div>

    </form>
  );
}

// ─── Confirmation overlay (replaces form) ─────────────────────────────────────

interface BookingResult {
  name: string; phone: string; email: string;
  when: string; transport: string; pickup: string;
}

function ConfirmationScreen({ result, onReset }: { result: BookingResult; onReset: () => void }) {
  const sumRows = [
    { k: "Name",     v: result.name },
    { k: "Phone",    v: result.phone },
    ...(result.email ? [{ k: "Email", v: result.email }] : []),
    { k: "Visit",    v: result.when },
    { k: "Transport", v: result.transport },
    ...(result.transport !== "Own transport" && result.pickup
      ? [{ k: "Pickup point", v: result.pickup }]
      : []),
  ];

  return (
    <div
      className="nava-rise"
      style={{ padding: "21px 0", width: "100%", maxWidth: "620px" }}
    >
      <div style={{
        width: "64px", height: "64px", borderRadius: "50%",
        background: `color-mix(in srgb, ${N.forest} 14%, #fff)`,
        color: N.forestDeep,
        display: "flex", alignItems: "center", justifyContent: "center",
        marginBottom: "21px",
      }}>
        <CheckIcon size={28} />
      </div>

      <h2 style={{
        fontFamily: DISPLAY, fontWeight: 700, color: "#898378",
        fontSize: "clamp(42px, 8vw, 68px)",
        lineHeight: 1.02, textTransform: "uppercase",
        margin: "0 0 8px",
      }}>
        You&apos;re booked.
      </h2>
      <p style={{
        fontFamily: BODY, fontWeight: 300, fontSize: "17px",
        color: N.n600, margin: "0 0 28px", maxWidth: "44ch",
      }}>
        We&apos;ll call to confirm a day before your visit. A location pin and your visit details are on their way to your phone.
      </p>

      <SumCard rows={sumRows} />

      <div style={{ display: "flex", gap: "10px" }}>
        <button
          type="button"
          onClick={onReset}
          style={{
            fontFamily: BODY, fontWeight: 500, fontSize: "14px",
            letterSpacing: "0.02em",
            padding: "16px 34px",
            background: "transparent", color: N.ink,
            border: `1px solid ${N.n300}`, borderRadius: "4px",
            cursor: "pointer",
            transition: "border-color .15s, color .15s",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = N.forestDeep; e.currentTarget.style.color = N.forestDeep; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = N.n300; e.currentTarget.style.color = N.ink; }}
        >
          Book another visit
        </button>
      </div>
    </div>
  );
}

// ─── Page shell ───────────────────────────────────────────────────────────────

function BookPageInner({ brandName, logoUrl }: { brandName: string; logoUrl: string | null }) {
  const searchParams = useSearchParams();
  const projectSlug = searchParams.get("project") ?? undefined;
  const plotIdentifier = searchParams.get("plot") ?? undefined;
  const [confirmed, setConfirmed] = useState<BookingResult | null>(null);

  return (
    <>
      <style>{`
        @keyframes nava-spin { to { transform: rotate(360deg); } }
        @keyframes nava-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }
        .nava-rise { animation: nava-rise .45s cubic-bezier(0.16, 1, 0.3, 1) both; }
        @media (prefers-reduced-motion: reduce) {
          .nava-rise { animation: none; }
        }

        /* Layout */
        .shell { min-height: 100vh; min-height: 100dvh; display: grid; grid-template-columns: minmax(340px, 470px) 1fr; align-items: start; }

        /* Form grid helpers */
        .fgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
        .fgrid-span2 { grid-column: span 2; }
        .choicegrid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
        .whenwrap { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; align-items: start; }

        @media (max-width: 920px) {
          .shell { grid-template-columns: 1fr; }
          .brandpane-sticky { position: static !important; height: auto !important; overflow: visible !important; }
          .brandpane-facts { display: none !important; }
          .whenwrap { grid-template-columns: 1fr; }
          .fgrid { grid-template-columns: 1fr; }
          .fgrid-span2 { grid-column: span 1; }
          .choicegrid { grid-template-columns: 1fr; }
          .slot-grid { grid-template-columns: repeat(4, 1fr) !important; }
        }
      `}</style>

      <div className="shell">

        {/* ── Brand pane (left) ──────────────────────────────────────────── */}
        <aside
          className="brandpane-sticky"
          style={{
            background: N.paper,
            color: N.ink,
            borderRight: `1px solid ${N.n100}`,
            padding: "clamp(24px, 4vh, 44px) clamp(28px, 3vw, 48px)",
            display: "flex", flexDirection: "column",
            position: "sticky", top: 0, height: "100dvh",
            overflow: "hidden",
          }}
        >
          {/* Logo */}
          {logoUrl && (
            <a href="/" style={{ display: "block" }}>
              <Image
                src={logoUrl}
                alt={brandName}
                width={120}
                height={54}
                style={{ height: "54px", width: "auto", objectFit: "contain", mixBlendMode: "multiply" }}
                priority
                unoptimized
              />
            </a>
          )}

          {/* Middle: heading + description */}
          <div style={{ margin: "auto 0", display: "flex", flexDirection: "column", gap: "clamp(12px, 2.2vh, 21px)", padding: "clamp(16px, 3vh, 40px) 0" }}>
            <span style={{
              fontFamily: BODY, fontWeight: 700, fontSize: "12px",
              letterSpacing: "0.18em", textTransform: "uppercase",
              color: N.indianRed,
            }}>
              Site Visits
            </span>
            <h1 style={{
              fontFamily: DISPLAY, fontWeight: 700, lineHeight: 1.0,
              fontSize: "clamp(38px, min(4.6vw, 6vh), 68px)",
              textTransform: "uppercase", margin: 0,
              color: N.ink,
            }}>
              Book a<br />Site Visit
            </h1>
            <p style={{ fontFamily: BODY, color: N.n500, fontSize: "14px", maxWidth: "34ch", lineHeight: 1.65, margin: 0 }}>
              Walk the land before you decide. Our team will meet you on site, show you the open plots, and answer everything on the spot.
            </p>
          </div>

          {/* Fact rows */}
          <div className="brandpane-facts" style={{ display: "flex", flexDirection: "column", borderTop: `1px solid ${N.n200}` }}>
            {[
              { k: "Visit days", v: "Fri · Sat · Sun" },
              { k: "Hours",      v: "9:00 AM – 5:00 PM" },
              { k: "Duration",   v: "≈ 1 hour" },
              { k: "Pickup",     v: "Free, on request" },
            ].map(({ k, v }) => (
              <div key={k} style={{
                display: "flex", alignItems: "baseline", justifyContent: "space-between",
                gap: "16px", padding: "clamp(8px, 1.5vh, 13px) 0",
                borderBottom: `1px solid ${N.n200}`,
              }}>
                <span style={{ fontFamily: BODY, fontSize: "11px", letterSpacing: ".14em", textTransform: "uppercase", color: N.n500 }}>{k}</span>
                <span style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: "17px", color: N.ink, textAlign: "right" }}>{v}</span>
              </div>
            ))}
          </div>

          {/* Spectrum bar */}
          <div style={{ height: "5px", background: SPECTRUM, borderRadius: "999px", marginTop: "clamp(14px, 3vh, 34px)" }} />
        </aside>

        {/* ── Form pane (right) ──────────────────────────────────────────── */}
        <main style={{
          display: "flex", justifyContent: "center",
          padding: "55px clamp(24px, 6vw, 89px)",
          background: N.surface,
        }}>
          {confirmed ? (
            <ConfirmationScreen
              result={confirmed}
              onReset={() => setConfirmed(null)}
            />
          ) : (
            <div style={{ width: "100%" }}>
              <BookingForm brandName={brandName} projectSlug={projectSlug} plotIdentifier={plotIdentifier} onSuccess={(r) => setConfirmed(r)} />
            </div>
          )}
        </main>

      </div>
    </>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function BookPageClient({ brandName, logoUrl }: { brandName: string; logoUrl: string | null }) {
  return (
    <Suspense fallback={null}>
      <BookPageInner brandName={brandName} logoUrl={logoUrl} />
    </Suspense>
  );
}
