import MarketingNav from '@/components/marketing/MarketingNav'
import PlanHero from '@/components/marketing/PlanHero'
import DemoPlan from '@/components/marketing/DemoPlan'
import LeadForm from '@/components/marketing/LeadForm'
import Reveal from '@/components/marketing/Reveal'

const DEMO_URL = 'https://demo.xploresft.com'

/** Plot 42 alone, flipping status — the pain section's silent answer. */
function Plot42() {
  return (
    <svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true" className="mk-pain-42">
      <rect x="24" y="24" width="102" height="102" className="mk-42-rect" strokeWidth="1.5" />
      <text
        x="75" y="82" textAnchor="middle"
        style={{ fontFamily: 'var(--font-m)', fontSize: 22, fill: 'var(--muted)' }}
      >
        42
      </text>
      <line x1="24" y1="140" x2="126" y2="140" stroke="var(--line)" strokeWidth="1" />
      <line x1="24" y1="135" x2="24" y2="145" stroke="var(--line)" strokeWidth="1" />
      <line x1="126" y1="135" x2="126" y2="145" stroke="var(--line)" strokeWidth="1" />
    </svg>
  )
}

export default function BooksftLanding() {
  return (
    <>
      {/* ── Hero ── */}
      <header className="mk-hero">
        <MarketingNav demoUrl={DEMO_URL} />

        <PlanHero />
        <div className="mk-hero-fade" />

        <div className="mk-hero-inner mk-bleed">
          <h1>
            <span className="mk-line">Your layout.</span>
            <span className="mk-line">Live.</span>
          </h1>
          <p className="mk-hero-sub">Sell plots from a live site plan, not a PDF.</p>
          <div className="mk-hero-cta">
            <a href={DEMO_URL} className="mk-btn mk-btn--paper">See the demo</a>
            <a href="#contact" className="mk-btn mk-btn--ghost">Talk to us</a>
          </div>
          <div className="mk-legend" aria-hidden="true">
            <span><i className="mk-dot" style={{ background: 'var(--st-available)' }} /> Available</span>
            <span><i className="mk-dot" style={{ background: 'var(--st-booked)' }} /> Booked</span>
            <span><i className="mk-dot" style={{ background: 'var(--st-negotiation)' }} /> Negotiation</span>
          </div>
        </div>

        <div className="mk-scroll-cue" aria-hidden="true" />
      </header>

      <main>
        {/* ── Pain ── */}
        <section className="mk-pain">
          <div className="mk-bleed">
            <Reveal>
              <div className="mk-pain-grid">
                <Plot42 />
                <div className="mk-pain-copy">
                  <p className="mk-pain-quote">
                    “Is <em>42</em> still open?”
                  </p>
                  <p className="mk-pain-sub">Your buyers shouldn’t have to call to ask.</p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── The reveal ── */}
        <section className="mk-demo">
          <div className="mk-bleed">
            <Reveal>
              <div className="mk-demo-head">
                <div>
                  <h2>Every plot speaks for itself.</h2>
                </div>
                <div className="mk-demo-legend" aria-hidden="true">
                  <i><span className="mk-dot" style={{ background: 'var(--st-available)' }} /> Available</i>
                  <i><span className="mk-dot" style={{ background: 'var(--st-booked)' }} /> Booked</i>
                  <i><span className="mk-dot" style={{ background: 'var(--st-sold)' }} /> Sold</i>
                  <i><span className="mk-dot" style={{ background: 'var(--st-negotiation)' }} /> Negotiation</i>
                </div>
              </div>
            </Reveal>
            <Reveal>
              <DemoPlan />
            </Reveal>
            <p className="mk-demo-cta">
              <a href={DEMO_URL}>Walk through the demo <span className="mk-arr">→</span></a>
            </p>
          </div>
        </section>

        {/* ── Running it ── */}
        <section className="mk-run">
          <div className="mk-bleed">
            <Reveal>
              <div className="mk-run-grid">
                <div>
                  <h2>Sold? Mark it. Done.</h2>
                  <div className="mk-run-lines">
                    <p>Update from your phone.</p>
                    <p>Every enquiry in one place.</p>
                    <p>Pricing, documents, 360°s on the plot.</p>
                  </div>
                </div>
                {/* Plot 44, blown up — living through its sale in real time */}
                <div className="mk-run-visual" aria-hidden="true">
                  <div className="mk-run-parcel">
                    <span className="mk-run-num">44</span>
                    <span className="mk-stamp">
                      <span className="mk-dot" />
                      PLOT 44
                      <span className="mk-stamp-words">
                        <span style={{ color: 'var(--st-available)' }}>Available</span>
                        <span style={{ color: 'var(--st-booked)' }}>Booked</span>
                        <span style={{ color: '#b91c1c' }}>Sold</span>
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Membership ── */}
        <section className="mk-member">
          <div className="mk-bleed">
            <Reveal>
              <h2>Live in a day.</h2>
              <p className="mk-member-host">
                <b>yourname</b>.xploresft.com
              </p>
              <p>First project included. We do the setup.</p>
            </Reveal>
          </div>
        </section>

        {/* ── Contact ── */}
        <section className="mk-contact" id="contact">
          <div className="mk-bleed">
            <Reveal>
              <div className="mk-contact-grid">
                <h2>Show us your layout.</h2>
                <LeadForm />
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="mk-footer">
        <div className="mk-bleed">
          <div className="mk-footer-top">
            <a className="mk-footer-brand" href="/" aria-label="BookSFT home">
              <span className="mk-word">book<i>sft</i></span>
            </a>
            <nav className="mk-footer-links" aria-label="Footer">
              <a href={DEMO_URL}>Demo</a>
              <a href="mailto:business@xploresft.com">business@xploresft.com</a>
            </nav>
          </div>
          <div className="mk-footer-rule" />
          <div className="mk-footer-bottom">
            <span>© {new Date().getFullYear()} XploreSFT. All rights reserved.</span>
            <span className="mk-footer-by">
              by
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/xploresft-logo-white.png" alt="XploreSFT" height={15} style={{ height: 15, width: 'auto', display: 'block' }} />
            </span>
          </div>
        </div>
      </footer>
    </>
  )
}
