/* 買樓管家 v0.5
   改善總覽、交易編輯及當月搜尋。
   沿用原有資料庫及備份格式。
*/
(() => {
  "use strict";

  const A = window.HomeApp;
  if (!A) return;

  let editingId = null;
  let searchText = "";
  let typeFilter = "all";
  let saving = false;

  const e = A.escape;
  const own = (object, key) =>
    Object.prototype.hasOwnProperty.call(object, key);

  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

    const date = new Date(value + "T12:00:00Z");

    return !isNaN(date) &&
      date.toISOString().slice(0, 10) === value;
  }

  function accountName(state, id) {
    return state.accounts.find((a) => a.id === id)?.name ||
      "未知帳戶";
  }

  function monthTransactions(state) {
    return state.transactions.filter(
      (t) => t.date.slice(0, 7) === A.month
    );
  }

  function monthSelector() {
    return `
      <div class="field">
        <label for="selected-month">查看月份</label>
        <input
          id="selected-month"
          type="month"
          value="${e(A.month)}">
      </div>
    `;
  }

  function homeView() {
    const state = A.state;
    const transactions = monthTransactions(state);

    const income = transactions
      .filter((t) => t.type === "income")
      .reduce((sum, t) => sum + t.amount, 0);

    const expenses = transactions.filter(
      (t) => t.type === "expense"
    );

    const expense = expenses.reduce(
      (sum, t) => sum + t.amount, 0
    );

    const balance = state.accounts.reduce(
      (sum, a) => sum + A.balance(a.id), 0
    );

    const budgets = state.budgets[A.month] || {};
    const hasBudget = Object.keys(budgets).length > 0;

    const budgetTotal = Object.values(budgets).reduce(
      (sum, value) => sum + value, 0
    );

    const coveredExpense = expenses
      .filter((t) => own(budgets, t.category))
      .reduce((sum, t) => sum + t.amount, 0);

    const uncoveredExpense = expense - coveredExpense;
    const remaining = budgetTotal - coveredExpense;

    const plan = state.plan || {};

    const safeAllocation = (key) => {
      const value = plan[key];

      return Number.isSafeInteger(value) && value >= 0
        ? value : 0;
    };

    const reserved =
      safeAllocation("taxSaved") +
      safeAllocation("emergencySaved") +
      safeAllocation("houseSaved");

    const unallocated = balance - reserved;

    let budgetContent;

    if (!hasBudget) {
      budgetContent = `
        <p><strong>尚未設定本月支出預算</strong></p>
        <p class="hint">
          未設定不等於零預算，因此不會直接判定超支。
        </p>
        <button type="button" data-page="budget">
          設定本月預算
        </button>
      `;
    } else {
      budgetContent = `
        <p>已設定分類的預算總額：
          <strong>${A.money(budgetTotal)}</strong>
        </p>
        <p>這些分類的實際支出：
          <strong>${A.money(coveredExpense)}</strong>
        </p>
        <p>這些分類的預算餘額：
          <strong class="${remaining < 0 ? "danger-text" : ""}">
            ${A.money(remaining)}
          </strong>
        </p>
        <p>未設定預算分類的支出：
          <strong>${A.money(uncoveredExpense)}</strong>
        </p>
        <p class="hint">
          預算餘額不是帳戶餘額。
          未設定分類的支出已計入本月總支出，
          但沒有從其他分類的預算扣除。
        </p>
        <button type="button" data-page="budget">
          查看及修改預算
        </button>
      `;
    }

    return monthSelector() +
      A.card("目前帳戶淨結餘", `
        <div class="amount">${A.money(balance)}</div>
        <p class="hint">
          按全部已記錄交易計算，不是所選月份的月底結餘。
          已包括以負數記錄的信用卡欠款。
        </p>

        <div class="divider"></div>

        <p>已分配至稅款、應急金及買樓：
          <strong>${A.money(reserved)}</strong>
        </p>
        <p>尚未分配：
          <strong class="${unallocated < 0 ? "danger-text" : ""}">
            ${A.money(unallocated)}
          </strong>
        </p>

        ${unallocated < 0 ? `
          <div class="notice warning">
            資金分配超過目前淨結餘，請到「買樓」調整。
          </div>
        ` : ""}

        <p class="hint">
          尚未分配不代表可以全部消費，
          仍需考慮未付款項及未設定的預留。
        </p>
      `) +
      A.card("所選月份收支", `
        <div class="grid-2">
          <div class="stat">
            收入
            <strong>${A.money(income)}</strong>
          </div>
          <div class="stat">
            支出
            <strong>${A.money(expense)}</strong>
          </div>
        </div>

        <p>收支結餘：
          <strong>${A.money(income - expense)}</strong>
        </p>
        <p class="hint">
          期初結餘及帳戶轉帳不計入收入或支出。
        </p>

        <button
          type="button"
          class="primary full"
          data-page="ledger">
          ＋ 記一筆
        </button>
      `) +
      A.card("所選月份預算", budgetContent) +
      A.card("帳戶", state.accounts.length
        ? state.accounts.map((account) => `
          <div class="transaction row">
            <span>${e(account.name)}</span>
            <strong>${A.money(A.balance(account.id))}</strong>
          </div>
        `).join("")
        : `
          <p>請先到「更多」建立帳戶及期初結餘。</p>
          <button type="button" data-page="more">
            新增帳戶
          </button>
        `
      );
  }

  function accountOptions(state, selected) {
    return state.accounts.map((account) => `
      <option
        value="${e(account.id)}"
        ${account.id === selected ? "selected" : ""}>
        ${e(account.name)}
      </option>
    `).join("");
  }

  function categoryOptions(state, selected) {
    return state.categories.map((category) => `
      <option
        value="${e(category)}"
        ${category === selected ? "selected" : ""}>
        ${e(category)}
      </option>
    `).join("");
  }

  function searchValue(state, transaction) {
    const typeName = {
      income: "收入",
      expense: "支出",
      transfer: "轉帳 還信用卡"
    }[transaction.type];

    return [
      transaction.note,
      transaction.category,
      transaction.date,
      accountName(state, transaction.account),
      transaction.to
        ? accountName(state, transaction.to) : "",
      typeName,
      String(transaction.amount / 100),
      A.money(transaction.amount)
    ].join(" ").toLocaleLowerCase();
  }

  function matches(state, transaction) {
    const query = searchText.trim().toLocaleLowerCase();

    return (
      typeFilter === "all" ||
      transaction.type === typeFilter
    ) && (
      !query ||
      searchValue(state, transaction).includes(query)
    );
  }

  function ledgerView() {
    const state = A.state;

    if (!state.accounts.length) {
      return A.card("先建立帳戶", `
        <p>建立銀行、現金或信用卡帳戶後即可記帳。</p>
        <button
          type="button"
          class="primary full"
          data-page="more">
          新增帳戶
        </button>
      `);
    }

    const editing = state.transactions.find(
      (t) => t.id === editingId
    );

    if (!editing) editingId = null;

    const current = editing || {
      type: "expense",
      amount: null,
      date: A.today(),
      account: state.accounts[0].id,
      to: state.accounts[1]?.id || state.accounts[0].id,
      category: state.categories[0] || "",
      note: ""
    };

    const records = [...monthTransactions(state)].sort(
      (a, b) => b.date.localeCompare(a.date) ||
        b.created.localeCompare(a.created)
    );

    const visibleCount = records.filter(
      (t) => matches(state, t)
    ).length;

    const form = `
      <form id="enhanced-transaction-form">
        <input
          type="hidden"
          name="editingId"
          value="${e(editingId || "")}">

        <div class="field">
          <label for="enhanced-type">類型</label>
          <select id="enhanced-type" name="type">
            ${[
              ["expense", "支出"],
              ["income", "收入"],
              ["transfer", "轉帳／還信用卡"]
            ].map(([value, label]) => `
              <option value="${value}"
                ${current.type === value ? "selected" : ""}>
                ${label}
              </option>
            `).join("")}
          </select>
        </div>

        <div class="grid-2">
          <div class="field">
            <label for="tx-amount">金額 HK$</label>
            <input
              id="tx-amount"
              name="amount"
              inputmode="decimal"
              value="${current.amount === null
                ? "" : current.amount / 100}"
              placeholder="0.00"
              required>
          </div>

          <div class="field">
            <label for="enhanced-date">日期</label>
            <input
              id="enhanced-date"
              name="date"
              type="date"
              value="${e(current.date)}"
              max="${e(A.today())}"
              required>
          </div>
        </div>

        <div class="field">
          <label for="enhanced-account">
            付款／收款帳戶；轉帳時為轉出帳戶
          </label>
          <select id="enhanced-account" name="account">
            ${accountOptions(state, current.account)}
          </select>
        </div>

        <div
          id="enhanced-to-field"
          class="field"
          ${current.type === "transfer" ? "" : "hidden"}>
          <label for="enhanced-to">轉入帳戶</label>
          <select id="enhanced-to" name="to">
            ${accountOptions(state, current.to)}
          </select>
        </div>

        <div
          id="enhanced-category-field"
          class="field"
          ${current.type === "expense" ? "" : "hidden"}>
          <label for="enhanced-category">支出分類</label>
          <select id="enhanced-category" name="category">
            ${categoryOptions(state, current.category)}
          </select>
        </div>

        <div class="field">
          <label for="enhanced-note">備註／收入來源</label>
          <input
            id="enhanced-note"
            name="note"
            maxlength="200"
            value="${e(current.note)}"
            placeholder="例如：午餐、薪金、花紅">
        </div>

        <button type="submit" class="primary full">
          ${editing ? "儲存修改" : "儲存新紀錄"}
        </button>

        ${editing ? `
          <button
            type="button"
            class="full"
            style="margin-top:12px"
            data-upgrade-action="cancel-edit">
            取消修改
          </button>
        ` : ""}
      </form>

      <p class="hint">
        改動後記得按儲存。
        未儲存時切換頁面或月份，輸入內容不會保留。
      </p>
    `;

    const list = `
      <div class="field">
        <label for="record-search">搜尋當月紀錄</label>
        <input
          id="record-search"
          type="search"
          value="${e(searchText)}"
          placeholder="備註、分類、帳戶、日期或金額">
      </div>

      <div class="field">
        <label for="record-filter">交易類型</label>
        <select id="record-filter">
          ${[
            ["all", "全部"],
            ["expense", "支出"],
            ["income", "收入"],
            ["transfer", "轉帳"]
          ].map(([value, label]) => `
            <option value="${value}"
              ${typeFilter === value ? "selected" : ""}>
              ${label}
            </option>
          `).join("")}
        </select>
      </div>

      <p id="record-count" class="hint">
        顯示 ${visibleCount} / ${records.length} 筆
      </p>

      <div id="enhanced-records">
        ${records.map((transaction) => {
          const title = transaction.type === "expense"
            ? transaction.category
            : transaction.type === "income" ? "收入" : "轉帳";

          return `
            <article
              class="transaction"
              data-record-id="${e(transaction.id)}"
              ${matches(state, transaction) ? "" : "hidden"}>

              <div class="row">
                <strong>${e(title)}</strong>
                <strong
                  class="${transaction.type === "income" ? "good" : ""}">
                  ${A.money(transaction.amount)}
                </strong>
              </div>

              <div class="transaction-meta">
                ${e(transaction.date)}
                · ${e(accountName(state, transaction.account))}
                ${transaction.type === "transfer"
                  ? " → " + e(accountName(state, transaction.to)) : ""}
              </div>

              <p>${e(transaction.note)}</p>

              <div class="button-group">
                <button
                  type="button"
                  data-upgrade-action="edit"
                  data-id="${e(transaction.id)}">
                  編輯
                </button>

                <button
                  type="button"
                  class="danger"
                  data-upgrade-action="delete"
                  data-id="${e(transaction.id)}">
                  刪除
                </button>
              </div>
            </article>
          `;
        }).join("")}
      </div>

      <p
        id="record-empty"
        class="empty"
        ${visibleCount ? "hidden" : ""}>
        此月份沒有符合條件的紀錄。
      </p>
    `;

    return A.card(
      editing ? "編輯交易" : "新增紀錄",
      form
    ) + monthSelector() + A.card("當月紀錄", list);
  }

  function updateListFilter() {
    const state = A.state;

    const lookup = new Map(
      state.transactions.map((t) => [t.id, t])
    );

    const elements = document.querySelectorAll(
      "#enhanced-records [data-record-id]"
    );

    let visible = 0;

    elements.forEach((element) => {
      const transaction = lookup.get(element.dataset.recordId);
      const show = transaction && matches(state, transaction);

      element.hidden = !show;
      if (show) visible++;
    });

    const counter = document.getElementById("record-count");
    const empty = document.getElementById("record-empty");

    if (counter) {
      counter.textContent =
        `顯示 ${visible} / ${elements.length} 筆`;
    }

    if (empty) empty.hidden = visible > 0;
  }

  document.addEventListener("input", (event) => {
    if (event.target.id === "record-search") {
      searchText = event.target.value;
      updateListFilter();
    }
  });

  document.addEventListener("change", (event) => {
    if (event.target.id === "record-filter") {
      typeFilter = event.target.value;
      updateListFilter();
    }

    if (event.target.id === "enhanced-type") {
      const type = event.target.value;

      document.getElementById("enhanced-to-field").hidden =
        type !== "transfer";

      document.getElementById("enhanced-category-field").hidden =
        type !== "expense";
    }
  });

  document.addEventListener("submit", async (event) => {
    const form = event.target;

    if (form.id !== "enhanced-transaction-form") return;
    event.preventDefault();

    if (saving) {
      A.notify("儲存中，請稍候。");
      return;
    }

    saving = true;

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;

    const previousEditingId = editingId;

    try {
      const data = new FormData(form);
      const next = A.state;

      const id = String(data.get("editingId") || "");

      const old = id
        ? next.transactions.find((t) => t.id === id)
        : null;

      if (id && !old) {
        throw new Error("原有紀錄已不存在，請重新開啟記帳頁。");
      }

      const type = String(data.get("type"));

      const amount = A.cents(
        String(data.get("amount")).replace(/[,，]/g, "")
      );

      const date = String(data.get("date"));
      const account = String(data.get("account"));

      const to = type === "transfer"
        ? String(data.get("to")) : "";

      const category = type === "expense"
        ? String(data.get("category")) : "";

      const note = String(data.get("note")).trim();

      const source = next.accounts.find(
        (a) => a.id === account
      );

      const target = next.accounts.find(
        (a) => a.id === to
      );

      if (!["income", "expense", "transfer"].includes(type)) {
        throw new Error("交易類型不正確。");
      }

      if (amount <= 0) {
        throw new Error("金額必須大於零。");
      }

      if (!validDate(date) || date > A.today()) {
        throw new Error("請輸入有效日期，不能晚於今天。");
      }

      if (!source || date < source.date) {
        throw new Error("交易不能早於所選帳戶的期初結餘日期。");
      }

      if (
        type === "transfer" &&
        (!target || to === account || date < target.date)
      ) {
        throw new Error(
          "請選擇不同的轉入帳戶，並確認交易日期不早於其期初結餘日期。"
        );
      }

      if (
        type === "expense" &&
        !next.categories.includes(category)
      ) {
        throw new Error("請選擇有效的支出分類。");
      }

      if (note.length > 200) {
        throw new Error("備註最多200個字。");
      }

      const transaction = {
        id: old ? old.id : crypto.randomUUID(),
        type,
        amount,
        date,
        account,
        to,
        category,
        note,
        created: old ? old.created : new Date().toISOString()
      };

      if (old) {
        const index = next.transactions.findIndex(
          (t) => t.id === old.id
        );

        next.transactions[index] = transaction;
      } else {
        next.transactions.push(transaction);
      }

      editingId = null;

      await A.commit(next);

      A.notify(
        (old ? "交易已更新。" : "新紀錄已儲存。") +
        (date.slice(0, 7) !== A.month
          ? "請切換至交易所屬月份查看。" : "")
      );

    } catch (error) {
      editingId = previousEditingId;
      alert(error.message);

    } finally {
      saving = false;
      button.disabled = false;
    }
  });

  document.addEventListener("click", async (event) => {
    const button = event.target.closest(
      "button[data-upgrade-action]"
    );

    if (!button) return;

    if (saving) {
      A.notify("儲存中，請稍候。");
      return;
    }

    const action = button.dataset.upgradeAction;

    if (action === "cancel-edit") {
      editingId = null;
      A.render();
      return;
    }

    if (action === "edit") {
      editingId = button.dataset.id;
      A.render();
      window.scrollTo(0, 0);
      return;
    }

    if (action !== "delete") return;

    const next = A.state;

    const transaction = next.transactions.find(
      (t) => t.id === button.dataset.id
    );

    if (!transaction) return;

    if (!confirm(
      `確定刪除 ${transaction.date} 的 ` +
      `${A.money(transaction.amount)} 紀錄？\n` +
      "帳戶結餘及預算會重新計算。"
    )) return;

    saving = true;
    button.disabled = true;

    const previousEditingId = editingId;

    try {
      next.transactions = next.transactions.filter(
        (t) => t.id !== transaction.id
      );

      if (editingId === transaction.id) editingId = null;

      await A.commit(next);
      A.notify("交易已刪除。");

    } catch (error) {
      editingId = previousEditingId;
      alert(error.message);

    } finally {
      saving = false;
      button.disabled = false;
    }
  });

  A.register("home", homeView);
  A.register("ledger", ledgerView);
})();
