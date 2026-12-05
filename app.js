/* 買樓管家：記帳與預算核心 v0.2
   金額以整數「仙」保存。
   個人資料只由使用者在網站內輸入。
*/
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const escape = (s) => String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;",
      '"': "&quot;", "'": "&#39;"
    })[c]
  );

  const today = () => new Intl.DateTimeFormat(
    "en-CA",
    {
      timeZone: "Asia/Hong_Kong",
      year: "numeric", month: "2-digit", day: "2-digit"
    }
  ).format(new Date());

  const money = (n) => new Intl.NumberFormat(
    "zh-HK",
    {
      style: "currency",
      currency: "HKD",
      minimumFractionDigits: 2
    }
  ).format(n / 100);

  const cents = (value, signed = false) => {
    const text = String(value).trim();
    const pattern = signed
      ? /^-?\d+(\.\d{1,2})?$/
      : /^\d+(\.\d{1,2})?$/;

    if (!pattern.test(text)) {
      throw new Error("請輸入有效金額，最多兩位小數。");
    }

    const n = Math.round(Number(text) * 100);

    if (!Number.isSafeInteger(n) || Math.abs(n) > 1e14) {
      throw new Error("金額超出可處理範圍。");
    }

    return n;
  };

  const validDate = (s) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + "T12:00:00Z");
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  };

  const validMonth = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
  const clone = (o) => structuredClone(o);
  const uid = () => crypto.randomUUID();

  let state;
  let page = "home";
  let month = today().slice(0, 7);
  let busy = false;
  let started = false;

  const extraViews = {};

  function initialState() {
    return {
      schema: 1,
      accounts: [],
      transactions: [],
      categories: [
        "家用", "汽車", "飲食", "購物", "娛樂",
        "交通", "醫療", "保險", "進修", "稅款", "其他"
      ],
      budgets: {},
      plan: {}
    };
  }

  function accountName(id) {
    return state.accounts.find((a) => a.id === id)?.name || "未知帳戶";
  }

  function balance(id) {
    const account = state.accounts.find((a) => a.id === id);
    let result = account?.opening || 0;

    for (const t of state.transactions) {
      if (t.account === id) {
        result += t.type === "income" ? t.amount : -t.amount;
      }
      if (t.type === "transfer" && t.to === id) {
        result += t.amount;
      }
    }

    return result;
  }

  function totals() {
    const list = state.transactions.filter(
      (t) => t.date.slice(0, 7) === month
    );

    return {
      income: list.filter((t) => t.type === "income")
        .reduce((n, t) => n + t.amount, 0),
      expense: list.filter((t) => t.type === "expense")
        .reduce((n, t) => n + t.amount, 0),
      list
    };
  }

  function spending(category) {
    return totals().list
      .filter((t) => t.type === "expense" && t.category === category)
      .reduce((n, t) => n + t.amount, 0);
  }

  function notify(text) {
    let box = $("#toast");
    if (!box) return;
    box.textContent = text;
    box.hidden = false;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => { box.hidden = true; }, 4500);
  }

  async function commit(next) {
    if (busy) throw new Error("上一項操作儲存中，請稍候。");
    busy = true;

    try {
      await window.HomeDB.write(next);
      state = next;
    } finally {
      busy = false;
    }

    render();
  }

  function options(accounts = true) {
    const items = accounts
      ? state.accounts.map((a) => [a.id, a.name])
      : state.categories.map((c) => [c, c]);

    return items.map(([value, label]) =>
      `<option value="${escape(value)}">${escape(label)}</option>`
    ).join("");
  }

  const card = (title, content) =>
    `<section class="card"><h2>${escape(title)}</h2>${content}</section>`;

  function monthPicker() {
    return `<div class="field">
      <label for="selected-month">查看月份</label>
      <input id="selected-month" type="month" value="${month}">
    </div>`;
  }

  function homeView() {
    const t = totals();
    const net = state.accounts.reduce((n, a) => n + balance(a.id), 0);
    const budgets = state.budgets[month] || {};
    const limit = Object.values(budgets).reduce((a, b) => a + b, 0);

    return monthPicker() +
      card("帳戶淨結餘", `
        <div class="amount">${money(net)}</div>
        <p class="hint">
          已扣除以負數記錄的信用卡欠款；
          尚未扣除稅款、應急金等資金預留。
        </p>
      `) +
      card("本月收支", `
        <div class="grid-2">
          <div class="stat">收入<strong>${money(t.income)}</strong></div>
          <div class="stat">支出<strong>${money(t.expense)}</strong></div>
        </div>
        <p>實際結餘：<strong>${money(t.income - t.expense)}</strong></p>
        <p>支出預算：${money(limit)}</p>
        <p>預算餘額：${money(limit - t.expense)}</p>
        <p class="hint">期初結餘及轉帳不計入收入。</p>
        <button class="primary full" data-page="ledger">＋ 記一筆</button>
      `) +
      card("帳戶", state.accounts.length
        ? state.accounts.map((a) => `
          <div class="transaction row">
            <span>${escape(a.name)}</span>
            <strong>${money(balance(a.id))}</strong>
          </div>`).join("")
        : `<p>請先到「更多」新增帳戶及期初結餘。</p>
           <button data-page="more">新增帳戶</button>`);
  }

  function ledgerView() {
    if (!state.accounts.length) {
      return card("先建立帳戶", `
        <p>建立銀行、現金或信用卡帳戶後，即可開始記帳。</p>
        <button data-page="more" class="primary full">前往設定</button>
      `);
    }

    const records = [...totals().list].sort(
      (a, b) => b.date.localeCompare(a.date) ||
        b.created.localeCompare(a.created)
    );

    return card("新增紀錄", `
      <form id="transaction-form">
        <div class="field">
          <label for="tx-type">類型</label>
          <select id="tx-type" name="type">
            <option value="expense">支出</option>
            <option value="income">收入</option>
            <option value="transfer">轉帳／還信用卡</option>
          </select>
        </div>
        <div class="grid-2">
          <div class="field">
            <label for="tx-amount">金額 HK$</label>
            <input id="tx-amount" name="amount"
              inputmode="decimal" placeholder="0.00" required>
          </div>
          <div class="field">
            <label for="tx-date">日期</label>
            <input id="tx-date" name="date" type="date"
              value="${today()}" max="${today()}" required>
          </div>
        </div>
        <div class="field">
          <label for="tx-account">付款／收款帳戶</label>
          <select id="tx-account" name="account">${options()}</select>
        </div>
        <div id="transfer-field" class="field" hidden>
          <label for="tx-to">轉入帳戶</label>
          <select id="tx-to" name="to">${options()}</select>
        </div>
        <div id="category-field" class="field">
          <label for="tx-category">支出分類</label>
          <select id="tx-category" name="category">${options(false)}</select>
        </div>
        <div class="field">
          <label for="tx-note">備註／收入來源</label>
          <input id="tx-note" name="note" maxlength="200"
            placeholder="例如：午餐、薪金、花紅">
        </div>
        <button class="primary full" type="submit">儲存紀錄</button>
      </form>
    `) + monthPicker() + card("本月紀錄", records.length
      ? records.map((t) => `
        <div class="transaction">
          <div class="row">
            <strong>${escape(
              t.type === "transfer" ? "轉帳" :
              t.type === "income" ? "收入" : t.category
            )}</strong>
            <strong class="${t.type === "income" ? "good" : ""}">
              ${money(t.amount)}
            </strong>
          </div>
          <div class="transaction-meta">
            ${escape(t.date)} · ${escape(accountName(t.account))}
            ${t.type === "transfer"
              ? " → " + escape(accountName(t.to)) : ""}
          </div>
          <p>${escape(t.note)}</p>
          <button class="danger" data-delete="${escape(t.id)}">刪除</button>
        </div>`).join("")
      : `<p class="empty">本月尚未有紀錄。</p>`);
  }

  function budgetView() {
    const budgets = state.budgets[month] || {};

    return monthPicker() + card("每月支出預算", `
      <p class="hint">
        預算不會自動生成支出；實際支出由記帳紀錄計算。
        留空代表尚未設定。
      </p>
      <form id="budget-form">
        ${state.categories.map((c, i) => {
          const actual = spending(c);
          const limit = budgets[c];
          const has = Number.isSafeInteger(limit);
          const ratio = has && limit > 0
            ? Math.min(100, actual / limit * 100)
            : actual > 0 && has ? 100 : 0;

          return `<div class="field">
            <label for="budget-${i}">${escape(c)}</label>
            <input id="budget-${i}" name="budget-${i}"
              inputmode="decimal"
              value="${has ? limit / 100 : ""}"
              placeholder="未設定">
            <progress max="100" value="${ratio}"
              aria-label="${escape(c)}預算使用率"
              class="${has && actual > limit ? "over" : ""}"></progress>
            <div class="hint">
              已用 ${money(actual)}
              ${has ? " · 剩餘 " + money(limit - actual) : " · 未設預算"}
            </div>
          </div>`;
        }).join("")}
        <button class="primary full" type="submit">儲存本月預算</button>
      </form>
      <button class="full" style="margin-top:12px"
        data-action="copy-budget">複製上月預算</button>
    `);
  }

  function moreView() {
    return card("新增帳戶", `
      <p class="hint">
        期初結餘是開始記帳當日的餘額，不是收入。
        信用卡欠款請填負數，例如 -500。
        請勿輸入完整銀行帳號。
      </p>
      <form id="account-form">
        <div class="field">
          <label for="account-name">帳戶名稱</label>
          <input id="account-name" name="name"
            maxlength="40" placeholder="例如：主要銀行" required>
        </div>
        <div class="field">
          <label for="opening">期初結餘 HK$</label>
          <input id="opening" name="opening" type="text"
            value="0" required>
        </div>
        <div class="field">
          <label for="opening-date">結餘日期</label>
          <input id="opening-date" name="date"
            type="date" value="${today()}" max="${today()}" required>
        </div>
        <button class="primary full" type="submit">新增帳戶</button>
      </form>
    `) +
    card("新增支出分類", `
      <form id="category-form" class="stack">
        <input name="name" maxlength="40" required
          aria-label="分類名稱" placeholder="例如：訂閱服務">
        <button type="submit">新增分類</button>
      </form>
    `) +
    card("備份及還原", `
      <p class="hint">
        資料只存於此瀏覽器環境。
        備份檔含私人資料，未加密，請勿上傳公開儲存庫。
      </p>
      <button class="primary full" data-action="backup">
        匯出完整備份 JSON
      </button>
      <div class="divider"></div>
      <label for="restore-file">還原備份：會覆蓋現有帳簿</label>
      <input id="restore-file" type="file"
        accept=".json,application/json">
    `) +
    card("版本說明", `
      <p>目前為分階段測試版本。</p>
      <p class="hint">
        買樓模組、交易編輯、CSV報表及離線安裝功能
        會在後續步驟加入。正式記帳前先測試備份與還原。
      </p>
    `);
  }

  function render() {
    if (!started) return;

    const views = {
      home: homeView,
      ledger: ledgerView,
      budget: budgetView,
      more: moreView,
      house: () => card("買樓計劃", "<p>買樓模組尚未加入。</p>"),
      ...extraViews
    };

    $("#content").innerHTML = (views[page] || homeView)();

    document.querySelectorAll(".nav-button").forEach((b) => {
      if (b.dataset.page === page) {
        b.setAttribute("aria-current", "page");
      } else {
        b.removeAttribute("aria-current");
      }
    });
  }

  function validateBackup(data) {
    const fail = () => { throw new Error("備份格式不符，未有覆蓋資料。"); };
    const text = (v, max) => typeof v === "string" && v.length <= max;
    const amount = (v) => Number.isSafeInteger(v) && Math.abs(v) <= 1e14;

    if (!data || data.schema !== 1 ||
        !Array.isArray(data.accounts) ||
        !Array.isArray(data.transactions) ||
        !Array.isArray(data.categories) ||
        !data.budgets || typeof data.budgets !== "object" ||
        Array.isArray(data.budgets) ||
        !data.plan || typeof data.plan !== "object" ||
        Array.isArray(data.plan)) fail();

    const ids = new Set();

    for (const a of data.accounts) {
      if (!a || !text(a.id, 100) || !a.id || ids.has(a.id) ||
          !text(a.name, 40) || !a.name.trim() ||
          !amount(a.opening) || !validDate(a.date)) fail();
      ids.add(a.id);
    }

    const categories = new Set(data.categories);
    if (categories.size !== data.categories.length) fail();

    for (const c of data.categories) {
      if (!text(c, 40) || !c.trim() ||
          ["__proto__", "constructor", "prototype"].includes(c)) fail();
    }

    const txIds = new Set();

    for (const t of data.transactions) {
      if (!t || !text(t.id, 100) || !t.id || txIds.has(t.id) ||
          !["income", "expense", "transfer"].includes(t.type) ||
          !amount(t.amount) || t.amount <= 0 ||
          !validDate(t.date) || !ids.has(t.account) ||
          !text(t.note, 200) || !text(t.created, 50)) fail();

      if (t.type === "expense" && !categories.has(t.category)) fail();
      if (t.type === "transfer" &&
          (!ids.has(t.to) || t.to === t.account)) fail();

      txIds.add(t.id);
    }

    for (const [m, entries] of Object.entries(data.budgets)) {
      if (!validMonth(m) || !entries || typeof entries !== "object" ||
          Array.isArray(entries)) fail();

      for (const [c, value] of Object.entries(entries)) {
        if (!categories.has(c) || !amount(value) || value < 0) fail();
      }
    }

    return data;
  }

  function downloadBackup() {
    const file = {
      application: "home-plan",
      format: 1,
      exportedAt: new Date().toISOString(),
      data: state
    };

    const blob = new Blob(
      [JSON.stringify(file, null, 2)],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `home-plan-backup-${today()}-${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    notify("已發出下載請求，請確認檔案已保存。");
  }

  async function handleSubmit(event) {
    const form = event.target;

    if (![
      "account-form", "transaction-form",
      "budget-form", "category-form"
    ].includes(form.id)) return;

    event.preventDefault();

    if (busy) {
      notify("儲存中，請稍候。");
      return;
    }

    try {
      const f = new FormData(form);
      const next = clone(state);

      if (form.id === "account-form") {
        const name = String(f.get("name")).trim();
        const date = String(f.get("date"));

        if (!name || name.length > 40) throw new Error("請填寫帳戶名稱。");
        if (next.accounts.some((a) => a.name === name)) {
          throw new Error("已有同名帳戶。");
        }
        if (!validDate(date) || date > today()) {
          throw new Error("請填寫有效的結餘日期，不可晚於今天。");
        }

        next.accounts.push({
          id: uid(), name, date,
          opening: cents(f.get("opening"), true)
        });
      }

      if (form.id === "category-form") {
        const name = String(f.get("name")).trim();

        if (!name || name.length > 40 ||
            ["__proto__", "constructor", "prototype"].includes(name)) {
          throw new Error("請使用其他分類名稱。");
        }

        if (next.categories.includes(name)) {
          throw new Error("已有這個分類。");
        }

        next.categories.push(name);
      }

      if (form.id === "transaction-form") {
        const type = String(f.get("type"));
        const amount = cents(f.get("amount"));
        const date = String(f.get("date"));
        const account = String(f.get("account"));
        const to = type === "transfer" ? String(f.get("to")) : "";
        const source = next.accounts.find((a) => a.id === account);
        const target = next.accounts.find((a) => a.id === to);

        if (amount <= 0) throw new Error("金額必須大於零。");
        if (!["income", "expense", "transfer"].includes(type)) {
          throw new Error("交易類型不正確。");
        }
        if (!validDate(date) || date > today()) {
          throw new Error("請填寫已發生的交易日期，不可晚於今天。");
        }
        if (!source || date < source.date) {
          throw new Error("交易不能早於所選帳戶的期初結餘日期。");
        }
        if (type === "transfer" &&
            (!target || to === account || date < target.date)) {
          throw new Error("請選不同的轉入帳戶，並確認其結餘日期。");
        }

        next.transactions.push({
          id: uid(), type, amount, date, account, to,
          category: type === "expense"
            ? String(f.get("category")) : "",
          note: String(f.get("note")).trim().slice(0, 200),
          created: new Date().toISOString()
        });
      }

      if (form.id === "budget-form") {
        const entries = {};
        next.categories.forEach((category, i) => {
          const value = String(f.get(`budget-${i}`)).trim();
          if (value !== "") entries[category] = cents(value);
        });
        next.budgets[month] = entries;
      }

      await commit(next);
      notify("已保存至本機。");
    } catch (error) {
      alert(error.message);
    }
  }

  async function handleClick(event) {
    const button = event.target.closest("button");
    if (!button || !started) return;

    try {
      if (button.dataset.page) {
        page = button.dataset.page;
        render();
        window.scrollTo(0, 0);
      }

      if (button.dataset.delete) {
        if (!confirm("確定刪除這筆紀錄？帳戶及預算會重新計算。")) return;
        const next = clone(state);
        next.transactions = next.transactions.filter(
          (t) => t.id !== button.dataset.delete
        );
        await commit(next);
        notify("已刪除。");
      }

      if (button.dataset.action === "backup") {
        downloadBackup();
      }

      if (button.dataset.action === "copy-budget") {
        const d = new Date(month + "-15T12:00:00Z");
        d.setUTCMonth(d.getUTCMonth() - 1);
        const previous = d.toISOString().slice(0, 7);

        if (!state.budgets[previous]) {
          throw new Error("上月沒有已保存的預算。");
        }
        if (!confirm("以已保存的上月預算覆蓋本月預算？")) return;

        const next = clone(state);
        next.budgets[month] = clone(next.budgets[previous]);
        await commit(next);
        notify("已複製上月預算。");
      }
    } catch (error) {
      alert(error.message);
    }
  }

  async function handleChange(event) {
    const el = event.target;

    if (el.id === "selected-month") {
      if (validMonth(el.value)) {
        month = el.value;
        render();
      }
    }

    if (el.id === "tx-type") {
      $("#transfer-field").hidden = el.value !== "transfer";
      $("#category-field").hidden = el.value !== "expense";
    }

    if (el.id === "restore-file") {
      try {
        const file = el.files[0];
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) {
          throw new Error("備份檔超過10MB，未有匯入。");
        }

        const backup = JSON.parse(await file.text());
        if (backup.application !== "home-plan" || backup.format !== 1) {
          throw new Error("這不是支援的買樓管家備份。");
        }

        const restored = validateBackup(backup.data);
        const description =
          `將還原 ${restored.accounts.length} 個帳戶、` +
          `${restored.transactions.length} 筆交易。\n\n` +
          "這會覆蓋現有資料，請先匯出目前帳簿。\n確定繼續？";

        if (!confirm(description)) return;
        await commit(restored);
        notify("已還原備份。");
      } catch (error) {
        alert("未有完成還原：" + error.message);
      } finally {
        el.value = "";
      }
    }
  }

  async function boot() {
    const root = $("#content");
    if (!root) return;

    try {
      if (!window.HomeDB) throw new Error("找不到 db.js。");
      const saved = await window.HomeDB.read();
      state = saved === null ? initialState() : validateBackup(saved);
      started = true;
      render();
      document.addEventListener("submit", handleSubmit);
      document.addEventListener("click", handleClick);
      document.addEventListener("change", handleChange);
    } catch (error) {
      root.innerHTML = card("未能開啟資料", `
        <p>${escape(error.message)}</p>
        <p>請勿清除網站資料。先檢查檔案是否完整，或聯絡協助。</p>
      `);
    }
  }

  window.HomeApp = Object.freeze({
    get state() { return clone(state); },
    get month() { return month; },
    money,
    cents,
    escape,
    today,
    card,
    balance,
    notify,
    commit,
    render,
    register(name, view) {
      extraViews[name] = view;
      if (started) render();
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
