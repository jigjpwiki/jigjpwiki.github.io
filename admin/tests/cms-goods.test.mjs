import test from "node:test";
import assert from "node:assert/strict";
import fixture from "../../tests/fixtures/admin-vnext-baseline.json" with { type: "json" };
import { draftDetails, draftGroups, draftInput, prepareDraft, writeDraft } from "../src/cms-draft.mjs";
import { publicationPlan } from "../src/cms-publish.mjs";

const snapshot = { sha: "test-main", models: fixture };
const editor = { role: "editor", directPublish: true, scope: { organizations: ["org-000003"], categories: ["goods"] } };
const job = (operations) => ({ id: "goods-test", owner: "8ebf4fde-85a4-4d34-9feb-d1ba5c4de026", operations });
const resale = {
  key: "cms-sale-new-resale", campaignId: "campaign-000001",
  url: "https://example.com/resale", price: "4100", startsAt: "2027-01-01T10:00", endsAt: "",
};

test("a resale preserves the original published offer and restores both sale rows", async () => {
  const id = "product-000001";
  const original = fixture.goods.offers.find((offer) => offer.productId === id);
  const input = { ...draftDetails(snapshot, editor, "product", id), sha: snapshot.sha, entity: "product", id };
  input.sales.push(resale);
  const saved = writeDraft([], undefined, await prepareDraft(snapshot, editor, input));
  const restored = draftInput({ operations: draftGroups(saved.operations).get(saved.id) });
  assert.deepEqual(restored.sales.map((row) => row.url), [original.url, resale.url]);
  assert.equal(restored.sales[1].key, resale.key);

  const { plan } = await publicationPlan(snapshot, job(saved.operations), editor);
  const offers = plan.files.goods.offers.filter((row) => row.productId === id);
  assert.equal(offers.length, 2);
  assert.deepEqual(offers.find((row) => row.id === original.id), original);
  assert.equal(offers.find((row) => row.url === resale.url).startsAt, "2027-01-01T01:00:00.000Z");
});

test("a new campaign can be drafted with multiple sales and resolved against one campaign", async () => {
  const sales = [resale, { ...resale, key: "cms-sale-new-later", url: "https://example.com/later" }];
  const input = { entity: "product", sha: snapshot.sha, title: "複数販売枠の試験",
    talent: "tal-000010", image: "", identityUrl: "https://example.com/product", campaignTitle: "試験企画", sales };
  const saved = writeDraft([], undefined, await prepareDraft(snapshot, editor, input));
  const { plan } = await publicationPlan(snapshot, job(saved.operations), editor);
  const campaign = plan.files.goods.campaigns.at(-1);
  const product = plan.files.goods.products.at(-1);
  const offers = plan.files.goods.offers.filter((row) => row.campaignId === campaign.id);
  assert.equal(campaign.title, input.campaignTitle);
  assert.deepEqual(offers.map((row) => row.url), sales.map((row) => row.url));
  assert.ok(offers.every((row) => row.productId === product.id));
});

test("sales cannot edit an offer belonging to a different product", async () => {
  const id = "product-000001";
  const input = { ...draftDetails(snapshot, editor, "product", id), entity: "product", sha: snapshot.sha, id };
  const otherSale = fixture.goods.offers.find((row) => row.productId !== id);
  input.sales = [{ ...resale, id: otherSale.id }];
  await assert.rejects(prepareDraft(snapshot, editor, input), /cms_scope_denied/);
});

test("campaign draft restores multiple products and all sale references before publishing", async () => {
  const products = ["a", "b"].map((key) => ({
    key, title: "商品 " + key, talent: "tal-000010", image: "", identityUrl: "https://example.com/" + key,
    sales: ["direct", "resale"].map((saleKey) => ({
      key: saleKey, url: "https://example.com/" + key + "/" + saleKey, price: "1200",
    })),
  }));
  const input = { entity: "campaign", title: "新しい企画", products, sha: snapshot.sha };
  const saved = writeDraft([], undefined, await prepareDraft(snapshot, editor, input));
  const restored = draftInput({ operations: draftGroups(saved.operations).get(saved.id) });
  assert.deepEqual(restored.products.map(({ key, sales }) => [key, sales.map((sale) => sale.key)]),
    [["a", ["direct", "resale"]], ["b", ["direct", "resale"]]]);
  const replay = writeDraft(saved.operations, saved.id, await prepareDraft(snapshot, editor, restored));
  const { plan } = await publicationPlan(snapshot, job(replay.operations), editor);
  const campaign = plan.files.goods.campaigns.at(-1);
  for (const product of products) {
    const stored = plan.files.goods.products.find((row) => row.title === product.title);
    const sales = plan.files.goods.offers.filter((row) => row.productId === stored.id);
    assert.deepEqual(sales.map(({ campaignId }) => campaignId), [campaign.id, campaign.id]);
    assert.deepEqual(sales.map(({ url }) => url), product.sales.map(({ url }) => url));
  }
});

test("campaign batch editing can add a product and resale without replacing existing offers", async () => {
  const id = "campaign-000001";
  const input = { ...draftDetails(snapshot, editor, "campaign", id), entity: "campaign", id, sha: snapshot.sha };
  const original = fixture.goods.offers.filter((offer) => offer.campaignId === id);
  input.products[0].sales.push({ ...resale, key: "later" });
  input.products.push({ title: "追加商品", image: "", identityUrl: "https://example.com/new",
    talent: "tal-000010", sales: [{ ...resale, url: "https://example.com/new/sale", key: "first" }] });
  const operations = await prepareDraft(snapshot, editor, input);
  const { plan } = await publicationPlan(snapshot, job(writeDraft([], undefined, operations).operations), editor);
  const offers = plan.files.goods.offers.filter((offer) => offer.campaignId === id);
  assert.equal(offers.length, original.length + 2);
  assert.deepEqual(offers.filter(({ id }) => original.some((offer) => offer.id === id)), original);
});


test("unified campaign preserves explicit modes, images, distinct periods and historical offers across draft roundtrip", async () => {
  const all={role:"editor",directPublish:true,contentPolicy:"all-content-v1",scope:{}};
  const id="campaign-000001", original=draftDetails(snapshot,all,"campaign",id);
  const input={...original,entity:"campaign",id,sha:snapshot.sha,campaignImage:"https://example.com/campaign-image.png"};
  const first=input.products[0].sales[0];
  first.saleMode="preorder";first.startsAt="2026-11-15T21:00";first.endsAt="2026-11-25T23:59";
  input.products[0].sales.push({key:"resale",url:"https://example.com/goods-resale",price:"4100",saleMode:"first_come",startsAt:"2027-01-01T10:00",endsAt:"",status:"sold_out",periodNote:"在庫終了確認"});
  const previous=structuredClone(fixture.goods);
  const saved=writeDraft([],undefined,await prepareDraft(snapshot,all,input));
  const restored=draftInput({operations:draftGroups(saved.operations).get(saved.id)});
  assert.equal(restored.campaignImage,input.campaignImage);
  assert.equal(restored.products[0].sales[0].saleMode,"preorder");
  assert.equal(restored.products[0].sales[1].saleMode,"first_come");
  assert.equal(restored.products[0].sales[1].status,"sold_out");
  const replay=writeDraft(saved.operations,saved.id,await prepareDraft(snapshot,all,restored));
  const {plan}=await publicationPlan(snapshot,job(replay.operations),all);
  const goods=plan.files.goods;
  assert.equal(goods.campaigns.find(c=>c.id===id).image,input.campaignImage);
  assert.equal(goods.offers.find(o=>o.id===first.id).saleMode,"preorder");
  assert.ok(goods.offers.some(o=>o.productId===input.products[0].id&&o.url==="https://example.com/goods-resale"&&o.status==="sold_out"));
  for(const old of previous.offers.filter(o=>o.id!==first.id))assert.deepEqual(goods.offers.find(o=>o.id===old.id),old);
  assert.deepEqual(fixture.goods,previous);
  const invalid=structuredClone(input);invalid.products[0].sales[0].endsAt="";
  await assert.rejects(prepareDraft(snapshot,all,invalid));
  await assert.rejects(prepareDraft(snapshot,{...all,role:"viewer"},input),/cms_scope_denied/);
});
test("single merchandise registration produces only a product and its sale, without a synthetic campaign",async()=>{
  const all={role:"editor",directPublish:true,contentPolicy:"all-content-v1",scope:{}};
  const input={entity:"product",sha:snapshot.sha,title:"単独販売テスト",talent:"tal-000010",talentIds:["tal-000010"],groupIds:[],image:"https://example.com/item.png",identityUrl:"https://example.com/item",sales:[{key:"cms-sale-single",url:"https://example.com/item",price:"500",saleMode:"first_come",startsAt:"2027-01-01T10:00",endsAt:"",status:"unknown"}]};
  const ops=await prepareDraft(snapshot,all,input);
  assert.deepEqual(ops.map(o=>o.entity),["product","offer"]);
  const {plan}=await publicationPlan(snapshot,job(ops),all);
  assert.equal(plan.files.goods.campaigns.length,fixture.goods.campaigns.length);
  const item=plan.files.goods.products.find(p=>p.title===input.title),sale=plan.files.goods.offers.find(o=>o.productId===item.id);
  assert.equal(sale.campaignId,null);assert.equal(sale.saleMode,"first_come");
  const {scopedGoodsEntries}=await import("../src/cms-scope.mjs");
  const rows=scopedGoodsEntries({...fixture,...plan.files},all);
  assert.equal(rows.filter(r=>r.id===item.id&&r.entity==="product").length,1);
  assert.ok(rows.some(r=>r.entity==="campaign"&&r.productCount>1));
  assert.ok(!rows.some(r=>r.id==="product-000001"&&r.entity==="product"));
  assert.deepEqual(scopedGoodsEntries({...fixture,...plan.files},{role:"viewer",scope:{organizations:[],categories:[]}}),[]);
});

test("product deletion includes its sales, retains unrelated goods and records deletions",async()=>{
 const all={role:"editor",directPublish:true,contentPolicy:"all-content-v1",scope:{}};
 const id=fixture.goods.products[0].id;
 const sales=fixture.goods.offers.filter(o=>o.productId===id);
 const ops=await prepareDraft(snapshot,all,{entity:"product",id,sha:snapshot.sha,remove:true});
 assert.equal(ops.length,1+sales.length);
 const {plan}=await publicationPlan(snapshot,job(writeDraft([],undefined,ops).operations),all);
 assert.equal(plan.files.goods.products.length,fixture.goods.products.length-1);
 assert.equal(plan.files.goods.offers.some(o=>o.productId===id),false);
 assert.ok(plan.impact.records.every(r=>r.action==="delete"));
});
