import { component$, useComputed$, useSignal, useTask$ } from "@qwik.dev/core";
import {
  Link,
  routeLoader$,
  type DocumentHead,
  type RequestHandler,
} from "@qwik.dev/router";
import { Food } from "~/components/food";
import { Plate } from "~/components/plate";
import { wash } from "~/lib/families";
import { hrefFor, listOf, nameOf } from "~/lib/links";
import { shareMeta, SITE } from "~/lib/share";
import {
  FAMILIES,
  FLAVOURS,
  flavour,
  lookup,
  pairsWith,
  parseHave,
  suggest,
  type Suggestion,
} from "~/lib/pairings";

/** The search box sends `?add=eggplant`: turn it into a flavour and a clean URL. */
export const onGet: RequestHandler = ({ url, redirect }) => {
  const add = url.searchParams.get("add");
  if (add === null) return;
  const have = parseHave(url.searchParams.get("have"));
  const found = lookup(add);
  if (found && !have.includes(found.id)) have.push(found.id);
  const to = new URL(hrefFor(have), url);
  if (add.trim() && !found)
    to.searchParams.set("missing", add.trim().slice(0, 40));
  throw redirect(303, to.pathname + to.search);
};

export const useCupboard = routeLoader$(({ url }) => {
  const have = parseHave(url.searchParams.get("have"));
  return {
    have,
    missing: url.searchParams.get("missing"),
    suggestions: suggest(have),
  };
});

export default component$(() => {
  const cupboard = useCupboard();
  const touched = useSignal<string | null>(null);

  // A flavour added or taken out can leave the list (or the page) before its
  // pointerleave or blur fires, so neither clears `touched`, and the board stays
  // dimmed. That happens on every tap on a phone. Start afresh whenever the cupboard changes.
  useTask$(({ track }) => {
    track(() => cupboard.value);
    touched.value = null;
  });

  const have = cupboard.value.have;
  const all = cupboard.value.suggestions.filter(
    (s) => have.length > 1 && s.matches.length === have.length,
  );
  const some = cupboard.value.suggestions.filter((s) => !all.includes(s));

  const matches = useComputed$(() =>
    Object.fromEntries(
      cupboard.value.suggestions.map((s) => [s.id, s.matches]),
    ),
  );

  const note = useComputed$(() => {
    const id = touched.value;
    const words = (ids: string[]) =>
      listOf(ids.map((h) => nameOf(h).toLowerCase()));
    if (!id) {
      return have.length
        ? "Touch a flavour to see what it goes with. Click it to put it in the cupboard."
        : "Pick what's in the cupboard, or something you fancy, to start.";
    }
    const name = nameOf(id);
    if (cupboard.value.have.includes(id)) {
      const n = cupboard.value.suggestions.filter((x) =>
        x.matches.includes(id),
      ).length;
      return `${name} is in the cupboard: ${n} of the flavours here go with it. Click to take it out.`;
    }
    const s = cupboard.value.suggestions.find((x) => x.id === id);
    if (!s) {
      return have.length
        ? `${name} doesn't go with anything in the cupboard. It pairs with ${pairsWith(id)} flavours in all.`
        : `${name} pairs with ${pairsWith(id)} flavours. Click to put it in the cupboard.`;
    }
    const missing = cupboard.value.have.filter((h) => !s.matches.includes(h));
    return (
      `${s.name} goes with ${words(s.matches)}` +
      (missing.length ? `, but not ${words(missing)}.` : ".") +
      ` It pairs with ${pairsWith(s.id)} flavours in all.`
    );
  });

  return (
    <div class="page">
      <header class="top">
        <h1>What goes with what</h1>
        <p class="hand red">
          Tell me what's in the cupboard. I'll tell you what to add.
        </p>
      </header>

      <div class="layout">
        <section class="sheet cupboard" aria-labelledby="cupboard-h">
          <div class="cap">
            <h2 id="cupboard-h">The cupboard</h2>
            <p class="hand soft">
              {have.length
                ? `${have.length} ${have.length === 1 ? "flavour" : "flavours"} in`
                : "empty, for now"}
            </p>
          </div>

          <form class="find" action="/" method="get">
            {have.length > 0 && (
              <input type="hidden" name="have" value={have.join(",")} />
            )}
            <label class="hand" for="add">
              Add a flavour
            </label>
            <div class="find-row">
              <input
                id="add"
                name="add"
                // Qwik's input types leave out `list`, which links the datalist below.
                {...{ list: "flavour-names" }}
                autocomplete="off"
                placeholder="e.g. aubergine"
              />
              <button type="submit">Add</button>
            </div>
            <datalist id="flavour-names">
              {FLAVOURS.map((f) => (
                <option key={f.id} value={f.name} />
              ))}
            </datalist>
            {cupboard.value.missing && (
              <p class="hand red" role="alert">
                Couldn't find "{cupboard.value.missing}". Try a simpler word.
              </p>
            )}
          </form>

          {have.length > 0 && (
            <>
              <ul class="shelf" aria-label="In the cupboard">
                {have.map((id) => {
                  const f = flavour(id)!;
                  return (
                    <li key={id}>
                      <Food id={id} size={44} />
                      <span class="jar-name">{f.name}</span>
                      <Link
                        class="take"
                        scroll={false}
                        href={hrefFor(have.filter((h) => h !== id))}
                        aria-label={`Take ${f.name} out`}
                      >
                        ×
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Link class="hand clear" href="/" scroll={false}>
                Empty the cupboard
              </Link>
            </>
          )}

          <details class="browse" open={have.length === 0}>
            <summary class="hand">
              Browse all {FLAVOURS.length} flavours
            </summary>
            {FAMILIES.map((family) => (
              <div class="family" key={family}>
                <h3 class="small-caps">
                  <span class="swatch" style={{ background: wash(family) }} />
                  {family}
                </h3>
                <ul>
                  {FLAVOURS.filter((f) => f.family === family).map((f) => (
                    <li key={f.id}>
                      {have.includes(f.id) ? (
                        <span class="chip in" aria-current="true">
                          {f.name}
                        </span>
                      ) : (
                        <Link
                          class="chip"
                          href={hrefFor([...have, f.id])}
                          scroll={false}
                        >
                          {f.name}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </details>
        </section>

        <section class="sheet ideas" aria-labelledby="ideas-h">
          <div class="cap">
            <h2 id="ideas-h">What to add</h2>
            <p class="hand soft">
              {have.length
                ? `${cupboard.value.suggestions.length} flavours go with something in the cupboard`
                : "nothing in the cupboard yet"}
            </p>
          </div>

          <Plate have={have} matches={matches.value} touched={touched} />

          <div class={["board", touched.value && "live"]}>
            {have.length === 0 && (
              <p class="empty hand">
                Pick a flavour from the rim of the plate, or from the list, to
                see what goes with it.
              </p>
            )}
            {all.length > 0 && (
              <Tags
                title={
                  have.length === 2
                    ? "Goes with both"
                    : `Goes with all ${have.length}`
                }
                items={all}
                have={have}
                touched={touched}
                ringed
              />
            )}
            {some.length > 0 && (
              <Tags
                title={all.length ? "Goes with some" : "Goes with"}
                items={some}
                have={have}
                touched={touched}
              />
            )}
            {have.length > 0 && cupboard.value.suggestions.length === 0 && (
              <p class="empty hand">Nothing else pairs with all of these.</p>
            )}
          </div>

          <p class="note hand" aria-live="polite">
            {note.value}
          </p>
        </section>
      </div>

      <footer>
        Pairings from <cite>The Flavour Thesaurus</cite> (2010) and{" "}
        <cite>The Flavour Thesaurus: More Flavours</cite> (2023) by Niki Segnit:{" "}
        {FLAVOURS.length} flavours in {FAMILIES.length} families. Only which
        flavours pair is used here; read the books for why.{" "}
        <Link href="/pantry">See all {FLAVOURS.length} drawn</Link>. The look is
        inspired by Minicharts by April Zhu.
      </footer>
    </div>
  );
});

const Tags = component$<{
  title: string;
  items: Suggestion[];
  have: string[];
  touched: { value: string | null };
  ringed?: boolean;
}>(({ title, items, have, touched, ringed }) => (
  <div class="group">
    <h3 class="small-caps">{title}</h3>
    <ul class="tags">
      {items.map((s) => (
        <li key={s.id}>
          <Link
            class={["tag", ringed && "ringed", touched.value === s.id && "on"]}
            href={hrefFor([...have, s.id])}
            scroll={false}
            style={{ "--wash": wash(s.family) }}
            aria-label={`Add ${s.name}: goes with ${listOf(s.matches.map(nameOf))}`}
            onPointerEnter$={() => (touched.value = s.id)}
            onPointerLeave$={() => (touched.value = null)}
            onFocus$={() => (touched.value = s.id)}
            onBlur$={() => (touched.value = null)}
          >
            <Food id={s.id} size={38} class="tag-food" />
            <span class="tag-name">{s.name}</span>
            <span class="tag-family small-caps">{s.family}</span>
            <span class="dots" aria-hidden="true">
              {have.map((h) => (
                <i key={h} class={s.matches.includes(h) ? "hit" : ""} />
              ))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  </div>
));

export const head: DocumentHead = ({ resolveValue, url }) => {
  const { have } = resolveValue(useCupboard);
  const title = have.length
    ? `What goes with ${listOf(have.map(nameOf))}`
    : SITE;
  return { title, meta: shareMeta(url, title) };
};
