const primaryPrices = [8, 10, 15, 20, 28];
const secondaryPrices = [6, 25, 32, 35, 38, 39, 40, 44, 48, 98];
const storageKey = "sushi-splitter-v2";

const defaultState = {
  people: [
    { id: "me", name: "我" },
    { id: "friend", name: "朋友" },
  ],
  items: [],
  payerId: "me",
  discounts: {
    voucherFace: 0,
    voucherCost: 0,
    receiptCoupon: 0,
  },
};

let state = loadState();
let draft = null;
let nameEditPersonId = null;

const els = {
  totalAmount: document.querySelector("#totalAmount"),
  peopleList: document.querySelector("#peopleList"),
  personTotals: document.querySelector("#personTotals"),
  primaryPrices: document.querySelector("#primaryPrices"),
  secondaryPrices: document.querySelector("#secondaryPrices"),
  recordList: document.querySelector("#recordList"),
  emptyState: document.querySelector("#emptyState"),
  itemCount: document.querySelector("#itemCount"),
  drawer: document.querySelector("#orderDrawer"),
  scrim: document.querySelector("#drawerScrim"),
  drawerTitle: document.querySelector("#drawerTitle"),
  partsStatus: document.querySelector("#partsStatus"),
  totalPartsValue: document.querySelector("#totalPartsValue"),
  shareList: document.querySelector("#shareList"),
  quickActions: document.querySelector("#quickActions"),
  drawerPreview: document.querySelector("#drawerPreview"),
  saveItemBtn: document.querySelector("#saveItemBtn"),
  checkoutModal: document.querySelector("#checkoutModal"),
  payerSelect: document.querySelector("#payerSelect"),
  checkoutContent: document.querySelector("#checkoutContent"),
  nameModal: document.querySelector("#nameModal"),
  nameForm: document.querySelector("#nameForm"),
  nameModalEyebrow: document.querySelector("#nameModalEyebrow"),
  nameModalTitle: document.querySelector("#nameModalTitle"),
  personNameInput: document.querySelector("#personNameInput"),
  resetModal: document.querySelector("#resetModal"),
  priceModal: document.querySelector("#priceModal"),
  priceForm: document.querySelector("#priceForm"),
  customPriceInput: document.querySelector("#customPriceInput"),
};

function money(value) {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Number.isInteger(rounded) ? `¥${rounded}` : `¥${rounded.toFixed(2)}`;
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.people?.length) {
      return {
        ...structuredClone(defaultState),
        ...saved,
        discounts: {
          ...defaultState.discounts,
          ...(saved.discounts || {}),
        },
      };
    }
  } catch {
    localStorage.removeItem(storageKey);
  }
  return structuredClone(defaultState);
}

function persist() {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function totalsByPerson() {
  const totals = Object.fromEntries(state.people.map((person) => [person.id, 0]));
  for (const item of state.items) {
    for (const person of state.people) {
      const share = item.shares[person.id] || 0;
      totals[person.id] += item.price * (share / item.totalParts);
    }
  }
  return totals;
}

function numberValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function discountSummary(mealTotal) {
  const voucherFace = Math.min(numberValue(state.discounts.voucherFace), mealTotal);
  const voucherCost = voucherFace > 0 ? Math.min(numberValue(state.discounts.voucherCost), voucherFace) : 0;
  const receiptCouponInput = numberValue(state.discounts.receiptCoupon);
  const receiptThreshold = voucherFace > 0 ? voucherFace + receiptCouponInput : receiptCouponInput;
  const meetsReceiptMinimum = mealTotal > 50;
  const meetsStackThreshold = voucherFace > 0 ? mealTotal >= receiptThreshold : true;
  const canUseReceipt = receiptCouponInput > 0 && meetsReceiptMinimum && meetsStackThreshold;
  const receiptCoupon = canUseReceipt ? Math.min(receiptCouponInput, Math.max(0, mealTotal - voucherFace)) : 0;
  const remainingAfterCoupons = Math.max(0, mealTotal - voucherFace - receiptCoupon);
  const actualTotal = voucherFace > 0 ? voucherCost + remainingAfterCoupons : Math.max(0, mealTotal - receiptCoupon);
  const saved = Math.max(0, mealTotal - actualTotal);

  return {
    voucherFace,
    voucherCost,
    receiptCouponInput,
    receiptCoupon,
    receiptThreshold,
    meetsReceiptMinimum,
    meetsStackThreshold,
    canUseReceipt,
    remainingAfterCoupons,
    actualTotal,
    saved,
    ratio: mealTotal > 0 ? actualTotal / mealTotal : 1,
  };
}

function receiptWarning(discount) {
  if (discount.receiptCouponInput <= 0 || discount.canUseReceipt) return "";
  if (!discount.meetsReceiptMinimum) return "小票未计入：原价总消费需超过 ¥50。";
  if (!discount.meetsStackThreshold) return `小票未计入：当前原价需满 ${money(discount.receiptThreshold)} 才能叠加。`;
  return "";
}

function discountInputValue(key) {
  const value = Number(state.discounts[key]);
  return Number.isFinite(value) ? value : 0;
}

function assignedParts() {
  if (!draft) return 0;
  return Object.values(draft.shares).reduce((sum, value) => sum + value, 0);
}

function distributeEvenly(totalParts = draft.totalParts) {
  const shares = Object.fromEntries(state.people.map((person) => [person.id, 0]));
  if (!state.people.length) return shares;
  for (let index = 0; index < totalParts; index += 1) {
    shares[state.people[index % state.people.length].id] += 1;
  }
  return shares;
}

function splitOneEach() {
  draft.totalParts = Math.max(1, state.people.length);
  draft.shares = Object.fromEntries(state.people.map((person) => [person.id, 1]));
}

function renderPriceButtons() {
  els.primaryPrices.innerHTML = `${primaryPrices.map(priceButton).join("")}<button class="price-button custom-price-button" type="button" id="customPriceBtn">自定义</button>`;
  els.secondaryPrices.innerHTML = secondaryPrices.map(priceButton).join("");
  document.querySelectorAll("[data-price]").forEach((button) => {
    button.addEventListener("click", () => openDrawer(Number(button.dataset.price)));
  });
  document.querySelector("#customPriceBtn").addEventListener("click", openPriceModal);
}

function priceButton(price) {
  return `<button class="price-button" type="button" data-price="${price}">¥${price}</button>`;
}

function render() {
  const totals = totalsByPerson();
  const mealTotal = state.items.reduce((sum, item) => sum + item.price, 0);
  els.totalAmount.textContent = money(mealTotal);
  els.itemCount.textContent = `${state.items.length} 笔`;

  renderPeople();
  renderPersonTotals(totals);
  renderRecords();
  renderCheckout();
  persist();
}

function renderPeople() {
  els.peopleList.innerHTML = state.people
    .map(
      (person) => `
        <div class="person-pill">
          <button class="person-name-btn" type="button" data-rename="${person.id}">${person.name}</button>
          <button class="remove-person" type="button" data-remove-person="${person.id}" aria-label="移除 ${person.name}">×</button>
        </div>
      `,
    )
    .join("");

  document.querySelectorAll("[data-rename]").forEach((button) => {
    button.addEventListener("click", () => renamePerson(button.dataset.rename));
  });
  document.querySelectorAll("[data-remove-person]").forEach((button) => {
    button.addEventListener("click", () => removePerson(button.dataset.removePerson));
  });
}

function renderPersonTotals(totals) {
  els.personTotals.innerHTML = state.people
    .map(
      (person) => `
        <div class="total-tile">
          <span>${person.name}</span>
          <strong>${money(totals[person.id] || 0)}</strong>
        </div>
      `,
    )
    .join("");
}

function recordDetail(item) {
  return state.people
    .filter((person) => item.shares[person.id] > 0)
    .map((person) => `${person.name}${item.shares[person.id]}`)
    .join(" / ");
}

function renderRecords() {
  els.emptyState.hidden = state.items.length > 0;
  els.recordList.innerHTML = state.items
    .map(
      (item) => `
        <article class="record-card">
          <div class="record-main">
            <div class="record-title">
              <strong>${money(item.price)}</strong>
            </div>
            <div class="record-detail">${recordDetail(item)}</div>
          </div>
          <div class="record-actions">
            <button class="small-action" type="button" data-edit="${item.id}">改</button>
            <button class="small-action" type="button" data-delete="${item.id}">删</button>
          </div>
        </article>
      `,
    )
    .join("");

  document.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => editItem(button.dataset.edit));
  });
  document.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => {
      state.items = state.items.filter((item) => item.id !== button.dataset.delete);
      render();
    });
  });
}

function openDrawer(price, item = null) {
  draft = item
    ? structuredClone(item)
    : {
        id: makeId("item"),
        price,
        totalParts: Math.max(1, state.people.length),
        shares: distributeEvenly(Math.max(1, state.people.length)),
      };

  renderDrawer();
  els.scrim.hidden = false;
  els.drawer.classList.add("open");
  els.drawer.setAttribute("aria-hidden", "false");
}

function closeDrawer() {
  els.drawer.classList.remove("open");
  els.drawer.setAttribute("aria-hidden", "true");
  els.scrim.hidden = true;
  draft = null;
}

function renderDrawer() {
  if (!draft) return;
  const assigned = assignedParts();
  const isValid = assigned === draft.totalParts && assigned > 0;
  els.drawerTitle.textContent = money(draft.price);
  els.totalPartsValue.textContent = draft.totalParts;
  els.partsStatus.textContent = `已分 ${assigned} / ${draft.totalParts}`;
  els.partsStatus.className = isValid ? "" : "invalid";
  els.saveItemBtn.disabled = !isValid;

  els.quickActions.innerHTML = [
    `<button class="chip" type="button" data-even>均分</button>`,
    ...state.people.map((person) => `<button class="chip" type="button" data-all="${person.id}">${person.name}全吃</button>`),
  ].join("");

  els.shareList.innerHTML = state.people
    .map((person) => {
      const share = draft.shares[person.id] || 0;
      const amount = draft.price * (share / draft.totalParts);
      return `
        <div class="share-row">
          <div>
            <div class="share-name">${person.name}</div>
            <div class="share-money">${share} 份 · ${money(amount)}</div>
          </div>
          <div class="stepper">
            <button type="button" data-dec-share="${person.id}" aria-label="减少 ${person.name} 份数">−</button>
            <span>${share}</span>
            <button type="button" data-inc-share="${person.id}" aria-label="增加 ${person.name} 份数">+</button>
          </div>
        </div>
      `;
    })
    .join("");

  const preview = state.people
    .filter((person) => draft.shares[person.id] > 0)
    .map((person) => `${person.name} ${money(draft.price * ((draft.shares[person.id] || 0) / draft.totalParts))}`)
    .join("，");
  els.drawerPreview.textContent = isValid ? preview : assigned > draft.totalParts ? "分配份数超过了，减掉多出的份数后再加入。" : "还有份数没有分配。";
  els.drawerPreview.className = isValid ? "drawer-preview" : "drawer-preview invalid";

  document.querySelectorAll("[data-inc-share]").forEach((button) => {
    button.addEventListener("click", () => changeShare(button.dataset.incShare, 1));
  });
  document.querySelectorAll("[data-dec-share]").forEach((button) => {
    button.addEventListener("click", () => changeShare(button.dataset.decShare, -1));
  });
  document.querySelector("[data-even]")?.addEventListener("click", () => {
    splitOneEach();
    renderDrawer();
  });
  document.querySelectorAll("[data-all]").forEach((button) => {
    button.addEventListener("click", () => {
      draft.shares = Object.fromEntries(state.people.map((person) => [person.id, person.id === button.dataset.all ? draft.totalParts : 0]));
      renderDrawer();
    });
  });
}

function changeShare(personId, delta) {
  const next = Math.max(0, (draft.shares[personId] || 0) + delta);
  draft.shares[personId] = next;
  balanceTwoPersonShares(personId);
  renderDrawer();
}

function balanceTwoPersonShares(changedPersonId) {
  if (state.people.length !== 2 || !draft) return;
  const otherPerson = state.people.find((person) => person.id !== changedPersonId);
  if (!otherPerson) return;
  draft.shares[changedPersonId] = Math.min(draft.totalParts, draft.shares[changedPersonId] || 0);
  draft.shares[otherPerson.id] = draft.totalParts - draft.shares[changedPersonId];
}

function changeTotal(delta) {
  draft.totalParts = Math.max(1, draft.totalParts + delta);
  if (state.people.length === 2) {
    draft.shares = distributeEvenly();
  } else {
    const assigned = assignedParts();
    if (assigned === 0 || assigned > draft.totalParts) {
      draft.shares = distributeEvenly();
    }
  }
  renderDrawer();
}

function saveDraft() {
  if (!draft || assignedParts() !== draft.totalParts) return;
  const existingIndex = state.items.findIndex((item) => item.id === draft.id);
  if (existingIndex >= 0) {
    state.items[existingIndex] = draft;
  } else {
    state.items.unshift(draft);
  }
  closeDrawer();
  render();
}

function editItem(itemId) {
  const item = state.items.find((entry) => entry.id === itemId);
  if (item) openDrawer(item.price, item);
}

function addPerson() {
  openNameModal();
}

function renamePerson(personId) {
  const person = state.people.find((entry) => entry.id === personId);
  if (!person) return;
  openNameModal(personId);
}

function openNameModal(personId = null) {
  nameEditPersonId = personId;
  const person = state.people.find((entry) => entry.id === personId);
  els.nameModalEyebrow.textContent = person ? "修改名字" : "添加用餐人";
  els.nameModalTitle.textContent = person ? person.name : "新的用餐人";
  els.personNameInput.value = person?.name || `朋友${state.people.length}`;
  els.nameModal.hidden = false;
  requestAnimationFrame(() => {
    els.personNameInput.focus();
    els.personNameInput.select();
  });
}

function closeNameModal() {
  els.nameModal.hidden = true;
  nameEditPersonId = null;
}

function savePersonName(event) {
  event.preventDefault();
  const name = els.personNameInput.value.trim().slice(0, 12);
  if (!name) return;
  const person = state.people.find((entry) => entry.id === nameEditPersonId);
  if (person) {
    person.name = name;
  } else {
    const newPerson = { id: makeId("person"), name };
    state.people.push(newPerson);
    if (!state.payerId) state.payerId = newPerson.id;
  }
  closeNameModal();
  render();
}

function removePerson(personId) {
  if (state.people.length <= 1) return;
  if (state.items.some((item) => (item.shares[personId] || 0) > 0)) {
    alert("这个人已经在记录里吃过东西，先删除相关记录再移除。");
    return;
  }
  state.people = state.people.filter((person) => person.id !== personId);
  if (state.payerId === personId) state.payerId = state.people[0]?.id;
  render();
}

function renderCheckout() {
  const totals = totalsByPerson();
  const mealTotal = state.items.reduce((sum, item) => sum + item.price, 0);
  const discount = discountSummary(mealTotal);
  const warning = receiptWarning(discount);
  const payableTotals = Object.fromEntries(
    state.people.map((person) => [person.id, (totals[person.id] || 0) * discount.ratio]),
  );
  if (!state.people.some((person) => person.id === state.payerId)) {
    state.payerId = state.people[0]?.id;
  }

  els.payerSelect.innerHTML = state.people
    .map((person) => `<option value="${person.id}" ${person.id === state.payerId ? "selected" : ""}>${person.name}</option>`)
    .join("");

  const payer = state.people.find((person) => person.id === state.payerId);
  const transfers = state.people
    .filter((person) => person.id !== state.payerId && payableTotals[person.id] > 0)
    .map((person) => `<div class="transfer-row"><span>${person.name} 转给 ${payer?.name || "付款人"}</span><strong>${money(payableTotals[person.id])}</strong></div>`)
    .join("");

  els.checkoutContent.innerHTML = `
    <div class="settlement-total">
      <span>原价总计</span>
      <strong>${money(mealTotal)}</strong>
    </div>
    <section class="discount-panel" aria-label="优惠设置">
      <div class="section-head">
        <h2>优惠</h2>
        <span class="hint">不用就填 0</span>
      </div>
      <div class="discount-grid">
        <label>
          <span>代金券面额</span>
          <input class="mini-input" data-discount="voucherFace" inputmode="decimal" value="${discountInputValue("voucherFace")}" />
        </label>
        <label>
          <span>代金券实付</span>
          <input class="mini-input" data-discount="voucherCost" inputmode="decimal" value="${discountInputValue("voucherCost")}" />
        </label>
        <label>
          <span>小票抵扣</span>
          <input class="mini-input" data-discount="receiptCoupon" inputmode="decimal" value="${discountInputValue("receiptCoupon")}" />
        </label>
      </div>
      <div class="${warning ? "discount-note invalid" : "discount-note"}">
        ${
          warning
            ? warning
            : `优惠后实际应分摊 ${money(discount.actualTotal)}，已省 ${money(discount.saved)}。`
        }
      </div>
    </section>
    <div class="settlement-total payable-total">
      <span>优惠后应付</span>
      <strong>${money(discount.actualTotal)}</strong>
    </div>
    <div class="settlement-list">
      ${state.people.map((person) => `<div class="settlement-row"><span>${person.name}</span><strong>${money(payableTotals[person.id] || 0)}</strong></div>`).join("")}
    </div>
    <div class="settlement-list">
      ${transfers || '<div class="empty-state">还没有需要转账的金额。</div>'}
    </div>
  `;

  document.querySelectorAll("[data-discount]").forEach((input) => {
    input.addEventListener("change", () => {
      state.discounts[input.dataset.discount] = numberValue(input.value);
      persist();
      renderCheckout();
    });
  });
}

function openCheckout() {
  renderCheckout();
  els.checkoutModal.hidden = false;
}

function closeCheckout() {
  els.checkoutModal.hidden = true;
}

function resetMeal() {
  els.resetModal.hidden = false;
}

function closeResetModal() {
  els.resetModal.hidden = true;
}

function confirmResetMeal() {
  state = {
    ...structuredClone(defaultState),
    people: state.people,
    payerId: state.people.some((person) => person.id === state.payerId) ? state.payerId : state.people[0]?.id,
  };
  localStorage.removeItem(storageKey);
  closeResetModal();
  render();
}

function openPriceModal() {
  els.customPriceInput.value = "";
  els.priceModal.hidden = false;
  requestAnimationFrame(() => {
    els.customPriceInput.focus();
  });
}

function closePriceModal() {
  els.priceModal.hidden = true;
}

function saveCustomPrice(event) {
  event.preventDefault();
  const value = Number(els.customPriceInput.value.trim());
  if (!Number.isFinite(value) || value <= 0) return;
  closePriceModal();
  openDrawer(Math.round((value + Number.EPSILON) * 100) / 100);
}

document.querySelector("#addPersonBtn").addEventListener("click", addPerson);
document.querySelector("#resetBtn").addEventListener("click", resetMeal);
document.querySelector("#checkoutBtn").addEventListener("click", openCheckout);
document.querySelector("#closeCheckoutBtn").addEventListener("click", closeCheckout);
document.querySelector("#closeNameBtn").addEventListener("click", closeNameModal);
document.querySelector("#closeResetBtn").addEventListener("click", closeResetModal);
document.querySelector("#cancelResetBtn").addEventListener("click", closeResetModal);
document.querySelector("#confirmResetBtn").addEventListener("click", confirmResetMeal);
document.querySelector("#closePriceBtn").addEventListener("click", closePriceModal);
document.querySelector("#closeDrawerBtn").addEventListener("click", closeDrawer);
document.querySelector("#decreaseTotalBtn").addEventListener("click", () => changeTotal(-1));
document.querySelector("#increaseTotalBtn").addEventListener("click", () => changeTotal(1));
document.querySelector("#saveItemBtn").addEventListener("click", saveDraft);
els.scrim.addEventListener("click", closeDrawer);
els.payerSelect.addEventListener("change", () => {
  state.payerId = els.payerSelect.value;
  render();
});
els.checkoutModal.addEventListener("click", (event) => {
  if (event.target === els.checkoutModal) closeCheckout();
});
els.nameForm.addEventListener("submit", savePersonName);
els.nameModal.addEventListener("click", (event) => {
  if (event.target === els.nameModal) closeNameModal();
});
els.resetModal.addEventListener("click", (event) => {
  if (event.target === els.resetModal) closeResetModal();
});
els.priceForm.addEventListener("submit", saveCustomPrice);
els.priceModal.addEventListener("click", (event) => {
  if (event.target === els.priceModal) closePriceModal();
});

renderPriceButtons();
render();

if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
