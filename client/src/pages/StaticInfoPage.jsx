import { Link } from 'react-router-dom'
import { useLocale } from '../i18n/LocaleContext.jsx'

export default function StaticInfoPage({ kind }) {
  const { t } = useLocale()

  const blocks = {
    help: {
      eyebrow: t('helpPageEyebrow'),
      title: t('helpTitle'),
      lead: t('helpIntro'),
      steps: [t('helpSearch'), t('helpBorrow'), t('helpReturn'), t('helpFine')]
    },
    about: {
      eyebrow: t('aboutPageEyebrow'),
      title: t('aboutTitle'),
      lead: t('aboutIntro'),
      steps: [t('aboutName'), t('aboutVersion'), t('aboutGoal'), t('aboutBooks'), t('aboutDev')]
    },
    contact: {
      eyebrow: t('contactPageEyebrow'),
      title: t('contactTitle'),
      lead: t('contactIntro'),
      steps: [t('contactEmail'), t('contactPhone'), t('contactOffice'), t('contactRoom'), t('contactTime')]
    }
  }

  const cfg = blocks[kind] ?? blocks.help

  return (
    <section className="view">
      <div className="content-section static-overlay static-overlay--page">
        <div className="static-overlay__panel">
          <div className="static-overlay__toolbar">
            <p className="static-overlay__eyebrow">{cfg.eyebrow}</p>
            <Link to="/" className="btn ghost static-overlay__close">
              {t('backHome')}
            </Link>
          </div>
          <h2 className="static-doc-title">{cfg.title}</h2>
          <p className="static-doc-lead">{cfg.lead}</p>
          <ol className="static-doc-steps">
            {cfg.steps.map((line, i) => (
              <li key={i}>
                <span className="static-doc-step-text">{line}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
