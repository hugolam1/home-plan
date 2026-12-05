/* 買樓管家：帳戶管理及安全重設 */
(() => {
  "use strict";

  const A = window.HomeApp;
  if (!A) return;

  let working = false;

  function accountView() {
    const state = A.state;

    const list = state.accounts.map((account, index) => {
      const count = state.transactions.filter(
        (t) => t.account === account.id || t.to === account.id
      ).length;

      return A.card(account.name, `
        <p>目前結餘：
          <strong>${A.money(A.balance(account.id))}</strong>
        </p>
        <p class="hint">
          期初結餘日期：${A.escape(account.date)}
          · 相關交易：${count} 筆
        </p>

        <form data-account-edit="${A.escape(account.id)}">
          <div class="field">
            <label for="manage-name-${index}">帳戶名稱</label>
            <input
              id="manage-name-${index}"
              name="name"
              maxlength="40"
              value="${A.escape(account.name)}"
              required>
          </div>

          <div class="field">
            <label for="manage-opening-${index}">
              期初結餘 HK$
            </label>
            <input
              id="manage-opening-${index}"
              name="opening"
              type="text"
              value="${account.opening / 100}"
              required>
          </div>

          <p class="hint">
            這不是修改目前結餘。
            更改期初結餘會重新計算整個帳戶，
            不會新增收入或支出紀錄。
            信用卡期初欠款以負數表示。
          </p>

          <button type="submit" class="primary full">
            儲存帳戶修改
          </button>
        </form>

        <div class="divider"></div>

        <button
          type="button"
          class="danger full"
          data-account-delete="${A.escape(account.id)}"
          ${count ? "disabled" : ""}>
          刪除此帳戶
        </button>

        <p class="hint">
          ${count
            ? "已有交易，不能直接刪除。避免令帳目失去對應帳戶。"
            : "刪除帳戶亦會移除其期初結餘，請先確認。"}
        </p>
      `);
    }).join("");

    return `
      <button type="button" data-page="more">← 返回更多</button>

      ${A.card("帳戶管理", `
        <p>修改前建議先到「更多」匯出完整備份。</p>
        <p class="hint">
          修改期初結餘或刪除帳戶後，
          請到「買樓」檢查資金分配是否仍有足夠現金支持。
        </p>
      `)}

      ${list || A.card("尚未建立帳戶", `
        <p>請到「更多」新增帳戶。</p>
        <button type="button" data-page="more">前往新增</button>
      `)}

      ${A.card("清空帳簿：請小心", `
        <div class="notice warning">
          此操作會清除這個瀏覽器環境內的全部帳戶、
          交易、預算、自訂分類及買樓設定。
          不是只刪除測試交易。
        </div>

        <p>
          不會刪除 GitHub 網站，
          亦不會刪除已下載到「檔案」App 的備份。
        </p>

        <p class="hint">
          清空後如需取回舊資料，必須使用原有備份還原。
          請先確認備份已妥善保存。
        </p>

        <form id="reset-ledger-form">
          <div class="field">
            <label for="reset-phrase">
              請輸入：清空全部帳簿
            </label>
            <input
              id="reset-phrase"
              name="phrase"
              autocomplete="off"
              placeholder="清空全部帳簿"
              required>
          </div>

          <button type="submit" class="danger full">
            清空全部帳簿
          </button>
        </form>
      `)}
    `;
  }

  function emptyState() {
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

  document.addEventListener("submit", async (event) => {
    const form = event.target;
    const accountId = form.dataset.accountEdit;
    const isReset = form.id === "reset-ledger-form";

    if (!accountId && !isReset) return;

    event.preventDefault();

    if (working) {
      A.notify("儲存中，請稍候。");
      return;
    }

    working = true;
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;

    try {
      const data = new FormData(form);

      if (isReset) {
        if (String(data.get("phrase")).trim() !== "清空全部帳簿") {
          throw new Error("確認文字不正確，沒有清除任何資料。");
        }

        const state = A.state;

        const confirmed = confirm(
          `即將清除 ${state.accounts.length} 個帳戶、` +
          `${state.transactions.length} 筆交易，` +
          "以及所有預算和買樓設定。\n\n" +
          "請確認已保存備份。確定清空？"
        );

        if (!confirmed) return;

        await A.commit(emptyState());
        A.notify("帳簿已清空，可以重新建立正式帳戶。");
        window.scrollTo(0, 0);
        return;
      }

      const next = A.state;
      const account = next.accounts.find((a) => a.id === accountId);

      if (!account) throw new Error("找不到這個帳戶。");

      const name = String(data.get("name")).trim();
      const opening = A.cents(data.get("opening"), true);

      if (!name || name.length > 40) {
        throw new Error("帳戶名稱請填1至40個字。");
      }

      if (next.accounts.some(
        (a) => a.id !== accountId && a.name === name
      )) {
        throw new Error("已有同名帳戶，請使用其他名稱。");
      }

      if (opening !== account.opening) {
        const confirmed = confirm(
          "確定修改期初結餘？\n" +
          "帳戶目前結餘會隨之改變，" +
          "但不會新增收支紀錄。"
        );
        if (!confirmed) return;
      }

      account.name = name;
      account.opening = opening;

      await A.commit(next);
      A.notify("帳戶資料已更新。");

    } catch (error) {
      alert(error.message);
    } finally {
      working = false;
      if (button) button.disabled = false;
    }
  });

  document.addEventListener("click", async (event) => {
    const button = event.target.closest(
      "button[data-account-delete]"
    );

    if (!button || working) return;

    working = true;
    button.disabled = true;

    try {
      const id = button.dataset.accountDelete;
      const next = A.state;
      const account = next.accounts.find((a) => a.id === id);

      if (!account) throw new Error("找不到這個帳戶。");

      if (next.transactions.some(
        (t) => t.account === id || t.to === id
      )) {
        throw new Error("此帳戶已有交易，不能直接刪除。");
      }

      if (!confirm(
        `確定刪除「${account.name}」？\n` +
        `其期初結餘 ${A.money(account.opening)} 亦會移除。`
      )) return;

      next.accounts = next.accounts.filter((a) => a.id !== id);

      await A.commit(next);
      A.notify("帳戶已刪除，請檢查買樓資金分配。");

    } catch (error) {
      alert(error.message);
    } finally {
      working = false;
      button.disabled = false;
    }
  });

  A.register("accounts", accountView);
})();
