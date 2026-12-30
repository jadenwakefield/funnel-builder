// The way in: sign in, and the pages just before it. Outside the menu, so it
// brings the artist colours itself (data-app).

export function Door({ title, body, children }: { title: string; body: React.ReactNode; children?: React.ReactNode }) {
  return (
    <main data-app className="grid min-h-dvh place-items-center bg-background px-5 py-12 font-sans text-foreground">
      <div className="page-in w-full max-w-sm">
        <p className="flex items-center gap-2.5 font-title text-base font-semibold tracking-tight">
          <span className="grid size-8 place-items-center rounded-full bg-foreground" aria-hidden>
            <span className="flex h-3.5 items-stretch gap-[2px]">
              <i className="w-1 rounded-[1px] bg-background" />
              <i className="w-1 rounded-[1px] bg-background/60" />
              <i className="w-1 rounded-[1px] bg-background/30" />
            </span>
          </span>
          Funnels
        </p>
        <h1 className="mt-10 font-title text-3xl leading-tight font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-pretty text-muted-foreground">{body}</p>
        {children}
      </div>
    </main>
  );
}
