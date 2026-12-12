/* In-memory stand-in for the Prisma calls the services use. It models conditional updateMany, nested relation filters,
   {increment}, and the UNIQUE idempotencyKey constraint (throws a P2002-style error). It is NOT Postgres: it proves
   the application logic, not SQL behaviour or real transaction isolation. */
type Rec = Record<string, any>;
const RELATIONS: Record<string, Record<string, { model: string; fk: string }>> = {
  post: { business: { model: "business", fk: "businessId" } },
  publishingJob: { post: { model: "post", fk: "postId" } },
  approvalHistory: { post: { model: "post", fk: "postId" } },
};
const OPS = ["in", "lt", "lte", "gt", "gte", "has", "contains"];

export function createFakeDb() {
  const store: Record<string, Rec[]> = { business: [], post: [], postVersion: [], approvalHistory: [], publishingJob: [], publishingLog: [], user: [] };
  let seq = 0;
  const num = (v: any) => (v instanceof Date ? v.getTime() : v);

  function match(model: string, rec: Rec, where: Rec = {}): boolean {
    return Object.entries(where).every(([k, v]) => {
      if (k === "OR") return (v as Rec[]).some((w) => match(model, rec, w));
      const rel = RELATIONS[model]?.[k];
      if (rel && v && typeof v === "object") {
        const related = store[rel.model].find((r) => r.id === rec[rel.fk]);
        return !!related && match(rel.model, related, v);
      }
      const val = rec[k];
      if (v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) && OPS.some((o) => o in v)) {
        if ("in" in v) return v.in.includes(val);
        if ("lt" in v) return val != null && num(val) < num(v.lt);
        if ("lte" in v) return val != null && num(val) <= num(v.lte);
        if ("gt" in v) return val != null && num(val) > num(v.gt);
        if ("gte" in v) return val != null && num(val) >= num(v.gte);
        if ("has" in v) return Array.isArray(val) && val.includes(v.has);
        if ("contains" in v) return String(val ?? "").toLowerCase().includes(String(v.contains).toLowerCase());
      }
      return val === v;
    });
  }
  function withInclude(model: string, rec: Rec | undefined, include?: Rec) {
    if (!rec) return null;
    const out = { ...rec };
    for (const key of Object.keys(include ?? {})) {
      const rel = RELATIONS[model]?.[key];
      if (rel) out[key] = store[rel.model].find((r) => r.id === rec[rel.fk]) ?? null;
    }
    return out;
  }
  function applyData(rec: Rec, data: Rec) {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === "object" && "increment" in v) rec[k] = (rec[k] ?? 0) + v.increment;
      else if (v !== undefined) rec[k] = v;
    }
    rec.updatedAt = new Date();
  }
  const sorted = (rows: Rec[], orderBy?: Rec) => (orderBy && Object.values(orderBy)[0] === "desc" ? [...rows].reverse() : rows);

  function model(name: string) {
    return {
      findFirst: async ({ where, include }: Rec = {}) => withInclude(name, store[name].find((r) => match(name, r, where)), include),
      findUnique: async ({ where, include }: Rec) => withInclude(name, store[name].find((r) => match(name, r, where)), include),
      findMany: async ({ where, orderBy, skip = 0, take, include }: Rec = {}) => sorted(store[name].filter((r) => match(name, r, where)), orderBy).slice(skip, take ? skip + take : undefined).map((r) => withInclude(name, r, include)),
      count: async ({ where }: Rec = {}) => store[name].filter((r) => match(name, r, where)).length,
      create: async ({ data }: Rec) => {
        const { versions, ...rest } = data;
        if (name === "publishingJob" && store.publishingJob.some((j) => j.idempotencyKey === rest.idempotencyKey)) throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        const rec: Rec = { id: `${name}_${++seq}`, createdAt: new Date(), updatedAt: new Date(), ...defaults(name), ...rest };
        store[name].push(rec);
        if (versions?.create) store.postVersion.push({ id: `pv_${++seq}`, postId: rec.id, ...versions.create });
        return { ...rec };
      },
      update: async ({ where, data }: Rec) => {
        const rec = store[name].find((r) => match(name, r, where));
        if (!rec) throw Object.assign(new Error("Record not found"), { code: "P2025" });
        applyData(rec, data);
        return { ...rec };
      },
      updateMany: async ({ where, data }: Rec) => {
        const rows = store[name].filter((r) => match(name, r, where));
        rows.forEach((r) => applyData(r, data));
        return { count: rows.length };
      },
      delete: async ({ where }: Rec) => {
        const i = store[name].findIndex((r) => match(name, r, where));
        const [gone] = store[name].splice(i, 1);
        if (name === "post") for (const m of ["publishingJob", "approvalHistory", "postVersion"]) store[m] = store[m].filter((r) => r.postId !== gone.id);
        return gone;
      },
    };
  }
  function defaults(name: string): Rec {
    if (name === "post") return { approvalStatus: "DRAFT", warnings: [], warningsAcknowledged: false, scheduledAt: null, hashtags: [], cta: "" };
    if (name === "publishingJob") return { status: "QUEUED", attempts: 0, scheduledFor: null, startedAt: null, completedAt: null, lastError: null, providerResponse: null };
    return {};
  }

  const db: Rec = {
    business: model("business"), post: model("post"), postVersion: model("postVersion"), approvalHistory: model("approvalHistory"),
    publishingJob: model("publishingJob"), publishingLog: model("publishingLog"), user: model("user"),
    $transaction: async (arg: any) => (typeof arg === "function" ? arg(db) : Promise.all(arg)),
    __store: store,
    __reset: () => { for (const k of Object.keys(store)) store[k] = []; },
  };
  return db;
}

export const BUSINESS = { id: "b1", userId: "u1", name: "Brew", description: "A coffee shop", industry: "cafe", targetAudience: "all", brandVoice: "warm", language: "English", productsServices: ["Espresso"], keyFacts: ["Open 7am", "Students get 15% off"], prohibitedPhrases: ["cheapest"] };
