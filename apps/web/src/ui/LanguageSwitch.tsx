// Per-viewer UI language switch (2026-10-27, restyled 2026-11-05).
//
// Deliberately a CONTROL, not a link: a bordered segmented toggle with a
// globe glyph, shown in its own tools row above the legal links. The footer
// is otherwise underlined text links, so styling this as another link made
// it read like navigation instead of a preference.
//
// The i18n layer persists the choice exactly like ?lang= does. Inside
// Discord the initial language follows the client locale hint; on the web
// it follows the browser — a wrong guess is one click away from fixed.
import { useI18nControls, useLocale, useT } from "../i18n";
import styles from "./ui.module.css";

const OPTIONS = [
  { locale: "ja", label: "JA", name: "日本語" },
  { locale: "en", label: "EN", name: "English" },
] as const;

export function LanguageSwitch() {
  const t = useT();
  const locale = useLocale();
  const { setLocale } = useI18nControls();
  return (
    <fieldset className={styles.langSwitch} data-testid="language-switch">
      <legend className="sr-only">{t("表示言語")}</legend>
      <svg className={styles.langGlobe} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="M3.4 12h17.2M12 3.4c2.9 3.1 2.9 14.1 0 17.2M12 3.4c-2.9 3.1-2.9 14.1 0 17.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
        />
      </svg>
      {OPTIONS.map((option) => (
        <button
          key={option.locale}
          type="button"
          className={styles.langButton}
          aria-pressed={locale === option.locale}
          aria-label={option.name}
          data-testid={`lang-${option.locale}`}
          onClick={() => setLocale(option.locale)}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}
