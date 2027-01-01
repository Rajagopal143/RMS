import { Section } from "../components/bits";
import { TryOrder } from "../live/try-order";

export function Try() {
  return (
    <Section id="try">
      <div className="mx-auto mb-12 max-w-3xl text-center">
        <h2 className="title">Now run an order yourself</h2>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-pretty text-quiet">Three working screens, no sign-up. They follow FOODY's own rules: each cook sees only their foods, and a table can't pay while its food is cooking.</p>
      </div>
      <div className="wash-sky -mx-2 rounded-[2rem] p-3 sm:mx-0 sm:rounded-[2.5rem] sm:p-8">
        <TryOrder />
      </div>
    </Section>
  );
}
