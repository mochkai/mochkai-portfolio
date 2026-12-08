import type { Metadata } from "next";
import { ContactForm } from "@/components/ContactForm";
import { JoinTheParty } from "@/components/JoinTheParty";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/Card";
import { getRepository } from "@/lib/data";
import { issueContactFormToken, sendContactMessage } from "./actions";

export const metadata: Metadata = {
  title: "Contact",
  description: "Send a message, or find the other ways to get in touch.",
};

/**
 * The Contact page, "Join the party" (#32). A message form in a slate panel, and beside it
 * (below it on phones and tablets) the social links from {@link JoinTheParty}, floating on the
 * page with no panel (#67). The form is the only direct contact route: no email address is
 * published (#37).
 *
 * The page is fully static (no request-time parts), so the form also works without
 * JavaScript: in Next 16.4 a no-JavaScript action post to a partially prerendered page answers
 * with a blank document. With JavaScript, the form fetches its signed timing token after
 * hydration (`issueContactFormToken`). The owner's inbox for form
 * messages comes only from server env and never reaches the page.
 */
export default async function ContactPage() {
  const profile = await getRepository().getProfile();

  return (
    <>
      <PageHeader title="Contact" label="Join the party">
        <p>Hiring or building something? Send a message and it lands straight in my inbox.</p>
      </PageHeader>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <Card
          as="section"
          aria-labelledby="send-message-heading"
          className="px-5 py-7 sm:px-8 sm:py-8"
        >
          <div className="relative">
            <h2
              id="send-message-heading"
              className="font-display text-2xl font-semibold tracking-tight"
            >
              Send a message
            </h2>
            <p className="mt-2 mb-7 max-w-prose text-muted">
              Every field is required unless it says optional.
            </p>
            <ContactForm action={sendContactMessage} issueToken={issueContactFormToken} />
          </div>
        </Card>

        {/* Unboxed (#67); from lg its label lines up with the form panel's heading. */}
        <JoinTheParty socials={profile.socials} className="lg:pt-8" />
      </div>
    </>
  );
}
