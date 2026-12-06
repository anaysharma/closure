import { Calculator, Target, Sparkles } from "lucide-react";

export default function TantraMantra() {
  return (
    <div className="overview-page">
      <section className="hero overview-hero">
        <div className="hero-content">
          <span className="hero-badge">CLOSURE360 · CALCULATION CENTER</span>
          <h2>TANTRA MANTRA</h2>
          <p>
            Your operational calculation center.
            Target achievement and shipment planning tools will appear here.
          </p>
        </div>

        <div className="hero-decoration">
          <Calculator size={110} strokeWidth={0.8} />
        </div>
      </section>

      <section className="overview-metrics">
        <article className="metric-card metric-purple">
          <div className="metric-icon"><Target size={23} /></div>
          <div className="metric-info">
            <span>Target Calculator</span>
            <h3>Coming Soon</h3>
            <small>Shipment target calculations</small>
          </div>
        </article>

        <article className="metric-card metric-green">
          <div className="metric-icon"><Calculator size={23} /></div>
          <div className="metric-info">
            <span>Delivery Calculator</span>
            <h3>Coming Soon</h3>
            <small>Required additional deliveries</small>
          </div>
        </article>

        <article className="metric-card metric-pink">
          <div className="metric-icon"><Sparkles size={23} /></div>
          <div className="metric-info">
            <span>More Calculations</span>
            <h3>Coming Soon</h3>
            <small>Additional operational tools</small>
          </div>
        </article>
      </section>
    </div>
  );
}