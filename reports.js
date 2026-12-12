/* 買樓管家：月度報表及 CSV 匯出 v0.6
   不更改帳簿資料及備份格式。
*/
(() => {
  "use strict";

  const A = window.HomeApp;
  if (!A) return;

  const e = A.escape;
  const own = (object, key) =>
    Object.prototype.hasOwnProperty.call(object, key);

  function previousMonth(month) {
    const date = new Date(month + "-15T12:00:00Z");
    date.setUTCMonth(date.getUTCMonth() - 1);
    return date.toISOString().slice(0, 7);
  }

  function monthly(state, month) {
    const transactions = state.transactions.filter(
      (t) => t.date.slice(0, 7) === month
    );

    const income = transactions
      .filter((t) => t.type === "income")
      .reduce((sum, t) => sum + t.amount, 0);

    const expense = transactions
      .filter((t) => t.type === "expense")
      .reduce((sum, t) => sum + t.amount, 0);

    const transfers = transactions.filter(
      (t) => t.type === "transfer"
    ).length;

    return {
      transactions,
      income,
      expense,
      net: income - expense,
      transfers
    };
  }

  function categoryRows(state, month) {
    const budgets = state.budgets[month] || {};
    const result = monthly(state, month);
    const actual = new Map();

    result.transactions.forEach((t) => {
      if (t.type !== "expense") return;

      actual.set(
        t.category,
        (actual.get(t.category) || 0) + t.amount
      );
    });

    return state.categories.map((category) => ({
      category,
      actual: actual.get(category) || 0,
      budget: own(budgets, category)
        ? budgets[category] : null
    })).sort(
      (a, b) => b.actual - a.actual ||
        a.category.localeCompare(b.category, "zh-Hant")
    );
  }

  function comparison(label, current, previous) {
    const difference = current - previous;

    let wording = "與上月相同";

    if (difference > 0) {
      wording = "較上月增加 " + A.money(difference);
    } else if (difference < 0) {
      wording = "較上月減少 " + A.money(-difference);
    }

    const percent = previous > 0
      ? `（${difference > 0 ? "+" : ""}` +
        `${(difference / previous * 100).toFixed(1)}%）`
      : "";

    return `
      <div class="transaction">
        <div class="row">
          <strong>${e(label)}</strong>
          <strong>${A.money(current)}</strong>
        </div>
        <p class="hint">${e(wording)} ${e(percent)}</p>
      </div>
    `;
  }

  function reportView() {
    const state = A.state;
    const month = A.month;
    const lastMonth = previousMonth(month);

    const current = monthly(state, month);
    const previous = monthly(state, lastMonth);
    const categories = categoryRows(state, month);

    const activeCategories = categories.filter(
      (row) => row.actual > 0 || row.budget !== null
    );

    const netRate = current.income > 0
      ? (current.net / current.income * 100).toFixed(1) + "%"
      : "不適用：本月沒有已記錄收入";

    const budgetTotal = categories.reduce(
      (sum, row) => sum + (row.budget ?? 0), 0
    );

    const coveredExpense = categories
      .filter((row) => row.budget !== null)
      .reduce((sum, row) => sum + row.actual, 0);

    const uncoveredExpense = categories
      .filter((row) => row.budget === null)
      .reduce((sum, row) => sum + row.actual, 0);

    const hasBudgets = categories.some(
      (row) => row.budget !== null
    );

    const categoryContent = activeCategories.map((row) => {
      const share = current.expense > 0
        ? row.actual / current.expense * 100 : 0;

      return `
        <div class="transaction">
          <div class="row">
            <strong>${e(row.category)}</strong>
            <strong>${A.money(row.actual)}</strong>
          </div>

          <progress
            max="100"
            value="${Math.min(100, share)}"
            aria-label="${e(row.category)}佔當月支出比例">
          </progress>

          <p class="hint">
            佔當月支出 ${share.toFixed(1)}%
          </p>

          ${row.budget === null
            ? `<p class="hint">此分類尚未設定預算。</p>`
            : `
              <p>預算：${A.money(row.budget)}</p>
              <p>
                ${row.actual > row.budget ? "超支" : "剩餘"}：
                <strong class="${
                  row.actual > row.budget ? "danger-text" : ""
                }">
                  ${A.money(Math.abs(row.budget - row.actual))}
                </strong>
              </p>
            `}
        </div>
      `;
    }).join("");

    return `
      <div class="field">
        <label for="selected-month">報表月份</label>
        <input
          id="selected-month"
          type="month"
          value="${e(month)}">
      </div>

      ${A.card("月度收支報表", `
        <div class="grid-2">
          <div class="stat">
            收入
            <strong>${A.money(current.income)}</strong>
          </div>
          <div class="stat">
            支出
            <strong>${A.money(current.expense)}</strong>
          </div>
        </div>

        <p>收支結餘：
          <strong>${A.money(current.net)}</strong>
        </p>

        <p>收支結餘率：
          <strong>${e(netRate)}</strong>
        </p>

        <p class="hint">
          結餘率＝（收入－支出）÷收入。
          不代表已撥入買樓基金的儲蓄率。
        </p>

        <p class="hint">
          共 ${current.transactions.length} 筆紀錄，
          當中 ${current.transfers} 筆為轉帳。
          轉帳及期初結餘不計入收支。
        </p>
      `)}

      ${A.card("與上月比較", `
        <p class="hint">
          比較 ${e(month)} 與 ${e(lastMonth)}。
          只比較已記錄交易，未記帳不代表沒有花費；
          未完結月份亦不是完整月份比較。
        </p>

        ${comparison("收入", current.income, previous.income)}
        ${comparison("支出", current.expense, previous.expense)}

        <p>上月收支結餘：
          <strong>${A.money(previous.net)}</strong>
        </p>

        ${previous.transactions.length === 0 ? `
          <div class="notice">
            上月沒有紀錄，暫不能判斷支出改善或惡化。
          </div>
        ` : ""}
      `)}

      ${A.card("預算摘要", hasBudgets ? `
        <p>已設定分類預算：${A.money(budgetTotal)}</p>
        <p>這些分類已用：${A.money(coveredExpense)}</p>
        <p>這些分類剩餘：
          <strong>${A.money(budgetTotal - coveredExpense)}</strong>
        </p>
        <p>未設定預算分類的支出：
          <strong>${A.money(uncoveredExpense)}</strong>
        </p>
        <p class="hint">
          個別分類可能已超支，即使合計預算仍有剩餘。
        </p>
      ` : `
        <p>尚未設定本月預算。</p>
        <button type="button" data-page="budget">
          前往設定預算
        </button>
      `)}

      ${A.card(
        "支出分類",
        categoryContent || '<p class="empty">本月沒有支出或分類預算。</p>'
      )}

      ${A.card("匯出 CSV", `
        <p class="hint">
          金額單位為港幣。
          可用 Numbers 或 Excel 開啟。
          CSV 不能用來完整還原帳簿。
        </p>

        <div class="stack">
          <button
            type="button"
            class="primary"
            data-report-export="month">
            匯出當月交易
          </button>

          <button
            type="button"
            data-report-export="all">
            匯出全部月份交易
          </button>

          <button
            type="button"
            data-report-export="categories">
            匯出當月分類預算報表
          </button>
        </div>

        <p class="hint">
          匯出檔包含私人財務資料，未加密。
          請勿上傳公開 GitHub 儲存庫。
        </p>
      `)}
    `;
  }

  function accountName(state, id) {
    return state.accounts.find((a) => a.id === id)?.name ||
      "未知帳戶";
  }

  function amountCell(cents) {
    return (cents / 100).toFixed(2);
  }

  /*
    所有欄位加雙引號並處理換行及雙引號。
    對可能被試算表當作公式的文字加上單引號。
  */
  function csvCell(value) {
    let text = String(value ?? "");

    if (/^[\s\uFEFF]*[=+\-@]/.test(text) ||
        /^[\t\r\n]/.test(text)) {
      text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';
  }

  function transactionRows(state, transactions) {
    const types = {
      income: "收入",
      expense: "支出",
      transfer: "轉帳"
    };

    const sorted = [...transactions].sort(
      (a, b) => a.date.localeCompare(b.date) ||
        a.created.localeCompare(b.created)
    );

    return [
      [
        "交易ID", "日期", "類型", "金額_HKD",
        "付款或收款帳戶", "轉入帳戶", "支出分類",
        "備註", "建立時間_UTC"
      ],
      ...sorted.map((t) => [
        t.id,
        t.date,
        types[t.type],
        amountCell(t.amount),
        accountName(state, t.account),
        t.type === "transfer"
          ? accountName(state, t.to) : "",
        t.type === "expense" ? t.category : "",
        t.note,
        t.created
      ])
    ];
  }

  function downloadCSV(filename, rows) {
    const text = "\uFEFF" + rows.map(
      (row) => row.map(csvCell).join(",")
    ).join("\r\n");

    const blob = new Blob(
      [text],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 60000);

    A.notify("已發出下載請求，請到「檔案」確認 CSV 已保存。");
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest(
      "button[data-report-export]"
    );

    if (!button) return;

    try {
      const state = A.state;
      const mode = button.dataset.reportExport;
      const stamp = Date.now();

      if (mode === "month") {
        downloadCSV(
          `home-plan-transactions-${A.month}-${stamp}.csv`,
          transactionRows(
            state,
            monthly(state, A.month).transactions
          )
        );
      }

      if (mode === "all") {
        downloadCSV(
          `home-plan-all-transactions-${stamp}.csv`,
          transactionRows(state, state.transactions)
        );
      }

      if (mode === "categories") {
        const rows = [
          [
            "月份", "分類", "預算_HKD",
            "實際支出_HKD", "剩餘預算_HKD",
            "超支_HKD", "預算狀態"
          ],
          ...categoryRows(state, A.month).map((row) => [
            A.month,
            row.category,
            row.budget === null ? "" : amountCell(row.budget),
            amountCell(row.actual),
            row.budget === null ? "" : amountCell(
              Math.max(0, row.budget - row.actual)
            ),
            row.budget === null ? "" : amountCell(
              Math.max(0, row.actual - row.budget)
            ),
            row.budget === null
              ? "未設定"
              : row.actual > row.budget ? "超支" : "預算內"
          ])
        ];

        downloadCSV(
          `home-plan-budget-${A.month}-${stamp}.csv`,
          rows
        );
      }

    } catch (error) {
      alert("匯出未完成：" + error.message);
    }
  });

  A.register("reports", reportView);
})();
