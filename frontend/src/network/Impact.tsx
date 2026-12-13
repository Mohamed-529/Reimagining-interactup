import { Intro, Icon } from './UI';
export default function Impact() {
  return (
    <div className="wrap page">
      <Intro
        label="Community & impact"
        title={
          <>
            From peers to <em>project teams.</em>
          </>
        }
      >
        Meet through a common interest, exchange a skill and put it to work. Here are two ways InteractUp
        describes its community in action.
      </Intro>
      <PeerStory />
      <section className="split story">
        <div>
          <span className="kicker">02 / Fieldwork</span>
          <h2>See a business up close.</h2>
        </div>
        <div>
          <p>
            In past mystery audits, students observed service at branches and documented the customer
            experience. In stock audits, teams checked physical inventory against records. Each task called for
            careful observation and clear reporting.
          </p>
          <a className="link" href="/partners?type=Company">
            Propose a live project <Icon />
          </a>
        </div>
      </section>
      <p className="credit">
        Source · <a href="https://www.interactup.in/">InteractUp’s initiative and project descriptions</a>,
        reviewed 13 December 2026. Past examples do not indicate current availability.
      </p>
    </div>
  );
}

function PeerStory() {
  return (
    <section className="split story">
      <div>
        <span className="kicker">01 / Peer learning</span>
        <h2>Take a turn teaching.</h2>
      </div>
      <div>
        <p>
          In Mind Nutrients, students study a topic independently and teach it to a small group in ten minutes.
          Explaining a valuation or a new AI workflow gives the presenter practice and peers a place to ask
          questions.
        </p>
        <a className="link" href="/explore?goal=Industry">
          Explore peer learning <Icon />
        </a>
      </div>
    </section>
  );
}
