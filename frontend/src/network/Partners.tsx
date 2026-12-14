import { objectives, organisations, pathways } from './types';
import { Intro, Consent, Submit, Icon } from './UI';
import { confirmed } from './data';
import { useBrief, guidance } from './partnersFlow';

const advice = {
  Company: 'Invite student teams to research a market, test an idea or work through a business problem.',
  Brand:
    'Set a creative challenge. Describe the audience, judging criteria and how student work will be credited.',
};
const steps = ['Your organisation', 'Programme brief', 'Contact & consent'];
type Flow = ReturnType<typeof useBrief>;
function Organisation({ field }: Readonly<Flow>) {
  return (
    <>
      <label>
        Organisation type
        <select {...field('organisation_type')}>
          {organisations.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label>
        Organisation name
        <input
          {...field('organisation')}
          autoComplete="organization"
          minLength={2}
          maxLength={120}
          required
        />
      </label>
      <label>
        Collaboration objective
        <select {...field('objective')}>
          {objectives.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    </>
  );
}
function Programme({ field, brief }: Readonly<Flow>) {
  return (
    <>
      <label>
        Programme pathway
        <select {...field('pathway')}>
          {pathways.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <small>{guidance[brief.pathway]}</small>
      <label>
        Intended audience
        <input {...field('audience')} minLength={2} maxLength={120} required />
      </label>
      <label>
        Geographic scope
        <input
          {...field('region')}
          placeholder="City, region or online"
          minLength={2}
          maxLength={120}
          required
        />
      </label>
      <label>
        Requirements
        <textarea {...field('requirements')} minLength={10} maxLength={1200} required />
      </label>
    </>
  );
}
function Contact({ field, brief }: Readonly<Flow>) {
  return (
    <>
      <div className="summary">
        <strong>
          {brief.organisation} · {brief.pathway}
        </strong>
        <p>
          {brief.objective} · {brief.audience} · {brief.region}
        </p>
        <small>{brief.requirements}</small>
      </div>
      <label>
        Contact name
        <input {...field('contact')} autoComplete="name" minLength={2} maxLength={120} required />
      </label>
      <label>
        Work email
        <input {...field('email')} type="email" autoComplete="email" maxLength={254} required />
      </label>
      <Consent>
        I agree to the platform storing this brief and using my details to contact me about this enquiry.
      </Consent>
    </>
  );
}
function Builder({ flow }: Readonly<{ flow: Flow }>) {
  const { step, write, back, advance, heading } = flow;
  const Step = [Organisation, Programme, Contact][step] ?? Contact;
  if (write.result && confirmed(write.result, 'E'))
    return (
      <section className="sheet" role="status">
        <h2 ref={heading} tabIndex={-1}>
          Enquiry received
        </h2>
        <p>Save this reference for follow-up.</p>
        <strong>{write.result.reference}</strong>
        <p>Your brief is in the review queue. Dates, scope and participation still need confirmation.</p>
        <a className="link" href="/partners">
          Start another enquiry <Icon />
        </a>
      </section>
    );
  return (
    <form
      className="sheet stack"
      onSubmit={(e) => {
        e.preventDefault();
        advance(e.currentTarget);
      }}
    >
      <ol className="brief-track" aria-label="Brief progress">
        {steps.map((name, i) => (
          <li key={name} aria-current={step === i ? 'step' : undefined} data-done={i <= step}>
            {name}
          </li>
        ))}
      </ol>
      <span className="kicker">Step {step + 1} of 3</span>
      <h2 ref={heading} tabIndex={-1}>
        {steps[step]}
      </h2>
      <fieldset key={step} className="stack" disabled={write.busy}>
        <Step {...flow} />
      </fieldset>
      <div className="actions">
        {step > 0 && (
          <button type="button" className="link" disabled={write.busy} onClick={back}>
            Back
          </button>
        )}
        <Submit
          label={step === 2 ? 'Submit enquiry' : 'Continue'}
          busy={write.busy}
          error={write.error || (write.result ? 'No reference received. Please retry.' : '')}
        />
      </div>
    </form>
  );
}
export default function Partners() {
  const flow = useBrief();
  return (
    <div className="wrap page split partners">
      <div className="partner-copy">
        <Intro
          label="Partners"
          title={
            <>
              Collaboration <em>Studio.</em>
            </>
          }
        >
          Bring students into a real brief. Tell us what you want to achieve and who should be involved.
        </Intro>
        <img
          className="workshop"
          width="1080"
          height="720"
          src="/workshop.webp"
          alt="A clay miniature of a student team presenting a project between campus and industry"
        />
        <div className="advice enter" aria-live="polite" key={flow.brief.organisation_type}>
          <Icon name={flow.brief.organisation_type === 'College' ? 'campus' : 'Industry'} size={32} />
          <h2>
            For {{ College: 'colleges', Company: 'companies', Brand: 'brands' }[flow.brief.organisation_type]}
          </h2>
          <p>
            {flow.brief.organisation_type === 'College'
              ? 'Build a campus chapter or propose a workshop around a skill your students want to practise.'
              : advice[flow.brief.organisation_type]}
          </p>
          <small>
            Submitting a proposal starts a review. Programme availability and costs are subject to discussion.
          </small>
        </div>
      </div>
      <Builder flow={flow} />
    </div>
  );
}
