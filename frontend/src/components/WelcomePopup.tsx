"use client";

export interface ParentGreetingData {
  title?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  display_name?: string | null;
  company_name?: string | null;
  message?: string | null;
}

interface WelcomePopupProps {
  isOpen?: boolean;
  displayName?: string | null;
  title?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  message?: string | null;
  onClose?: () => void;
}

function readLocalStorage(key: string): string {
  try {
    return (localStorage.getItem(key) || "").trim();
  } catch {
    return "";
  }
}

function resolveUserLabel(
  displayName?: string | null,
  title?: string | null,
  lastName?: string | null
): string {
  const resolvedTitle = (title || "").trim() || readLocalStorage("user_title");
  const resolvedLastName =
    (lastName || "").trim() || readLocalStorage("user_last_name");

  const titleAndLast = [resolvedTitle, resolvedLastName]
    .filter(Boolean)
    .join(" ");
  if (titleAndLast) return titleAndLast;

  const direct =
    (displayName || "").trim() || readLocalStorage("user_display_name");
  if (direct) return direct;

  return "";
}

function resolveCompanyLabel(companyName?: string | null): string {
  const raw = (
    (companyName || "").trim() ||
    readLocalStorage("company_name") ||
    "SWAIS AI"
  ).trim();

  if (/\bAI\b$/i.test(raw)) {
    return raw;
  }
  return `${raw} AI`;
}

export default function WelcomePopup({
  isOpen = true,
  displayName,
  title,
  lastName,
  companyName = "SWAIS AI",
  message,
  onClose,
}: WelcomePopupProps) {
  const resolvedName = resolveUserLabel(displayName, title, lastName);
  const resolvedCompany = resolveCompanyLabel(companyName);
  const customMessage = (message || "").trim();

  // Do not render if hidden or if no user label / custom message is available
  if (!isOpen || (!resolvedName && !customMessage)) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Welcome greeting"
      className="w-full flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/60 bg-slate-900/60 px-4 py-2.5 text-sm text-slate-100"
    >
      {customMessage ? (
        <p className="leading-snug text-slate-100">{customMessage}</p>
      ) : (
        <p className="leading-snug text-slate-100">
          Welcome,{" "}
          <span className="font-semibold text-white">{resolvedName}</span>.
          Your child’s progress, straight from their teachers —powered by{" "}
          <span className="font-semibold text-white">{resolvedCompany}</span>.
        </p>
      )}

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss greeting"
          className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}