/* 買樓管家：買樓目標及資金分配 v0.2
   所有私人數字均由使用者在本機輸入。
*/
(() => {
  "use strict";

  const A = window.HomeApp;

  if (!A) {
    console.error("house.js 必須在 app.js 之後載入。");
    return;
  }

  const definitions = [
    {
      title: "買樓目標",
      fields: [
        ["price", "目標樓價 HK$", "money"],
        ["loan", "預計按揭額 HK$", "money"],
        ["share", "你支付的首期比例 %", "percent"],
        ["fees", "你負責的買樓費用總額 HK$", "money"],
        ["target", "目標買樓日期", "date"]
      ],
      hint: "買樓費用請另計印花稅、律師費、佣金、裝修及保費等。" +
        "填你的個人分擔總額，不是兩人的合計。"
    },
    {
      title: "應急金及稅款目標",
      fields: [
        ["taxTarget", "尚待支付的稅款目標 HK$", "money"],
        ["emergencyTarget", "應急儲備目標 HK$", "money"]
      ],
      hint: "這裏設定需要準備的金額，並非已付款紀錄。"
    },
    {
      title: "現有資金分配",
      fields: [
        ["taxSaved", "已預留給稅款 HK$", "money"],
        ["emergencySaved", "已預留給應急金 HK$", "money"],
        ["houseSaved", "已預留給買樓基金 HK$", "money"]
      ],
      hint: "只分配帳戶內已經存在的資金；不會新增收入或支出。" +
        "未到帳的薪金、花紅及伴侶資金不要填入。"
    },
    {
      title: "買樓後的每月預算",
      fields: [
        ["income", "你的固定實收月薪 HK$", "money"],
        ["family", "買樓後家用 HK$", "money"],
        ["car", "汽車預算 HK$", "money"],
        ["personal", "個人支出 HK$", "money"],
        ["taxMonthly", "每月稅款預留 HK$", "money"],
        ["otherHousing", "你另付的住屋支出 HK$", "money"],
        ["keepSaving", "供樓後希望每月繼續儲蓄 HK$", "money"]
      ],
      hint: "本試算假設按揭由你全數支付。" +
        "伴侶支付的生活費不列入你的支出；你負責的部分才填入。" +
        "不把不確定的花紅平均當作月薪。"
    },
    {
      title: "員工按揭試算條款",
      fields: [
        ["rate", "按揭年利率 %", "rate"],
        ["years", "還款年期", "years"],
        ["stressRate", "較高利率情境 %（選填）", "rate"]
      ],
      hint: "採用每月等額本息攤還計算。" +
        "不是銀行報價，亦不確認員工福利或按保資格。" +
        "利率及年期未確認時請留空。"
    }
  ];

  const fields = definitions.flatMap((group) => group.fields);

  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + "T12:00:00Z");
    return !isNaN(date) &&
      date.toISOString().slice(0, 10) === value;
  }

  function values() {
    const saved = A.state.plan || {};
    const clean = {};

    for (const [key, , type] of fields) {
      const value = saved[key];

      if (type === "date") {
        clean[key] = typeof value === "string" &&
          validDate(value) ? value : "";
      } else {
        clean[key] = typeof value === "number" &&
          Number.isFinite(value) && value >= 0
          ? value : null;
      }
    }

    return clean;
  }

  function netFunds() {
    return A.state.accounts.reduce(
      (sum, account) => sum + A.balance(account.id), 0
    );
  }

  function allocated(p) {
    return (p.taxSaved || 0) +
      (p.emergencySaved || 0) +
      (p.houseSaved || 0);
  }

  function has(p, keys) {
    return keys.every((key) => p[key] !== null);
  }

  function progress(title, saved, goal) {
    if (goal === null) {
      return `<div class="field">
        <h3>${A.escape(title)}</h3>
        <p>已分配 ${A.money(saved || 0)} · 目標未設定</p>
      </div>`;
    }

    const amount = saved || 0;
    const percent = goal > 0
      ? Math.min(100, amount / goal * 100) : 100;

    return `<div class="field">
      <div class="row">
        <h3>${A.escape(title)}</h3>
        <strong>${percent.toFixed(1)}%</strong>
      </div>
      <progress max="100" value="${percent}"
        aria-label="${A.escape(title)}完成率"></progress>
      <p>${A.money(amount)} / ${A.money(goal)}</p>
      <p class="hint">
        ${goal === 0 ? "目前設定為毋須準備。" :
          amount >= goal ? "已達目前設定目標。" :
          "尚欠 " + A.money(goal - amount)}
      </p>
    </div>`;
  }

  function payment(principal, annualRate, years) {
    const months = Math.round(years * 12);
    if (months <= 0) return null;

    const rate = annualRate / 1200;
    if (rate === 0) return Math.round(principal / months);

    return Math.round(
      principal * rate /
      (1 - Math.pow(1 + rate, -months))
    );
  }

  function goalAmount(p) {
    if (!has(p, ["price", "loan", "share", "fees"])) {
      return null;
    }

    if (p.loan > p.price || p.share > 100) return null;

    return Math.round((p.price - p.loan) * p.share / 100) +
      p.fees;
  }

  function goalCard(p) {
    const goal = goalAmount(p);
    const funds = netFunds();
    const remainder = funds - allocated(p);

    let content = `
      <p>帳戶淨結餘：<strong>${A.money(funds)}</strong></p>
      <p>未分配金額：<strong>${A.money(remainder)}</strong></p>
      ${remainder < 0 ? `
        <div class="notice warning">
          已分配金額超過目前帳戶淨結餘。
          下列進度未獲全部現金支持，請先調整分配。
        </div>` : ""}
      <div class="divider"></div>
      ${progress("稅款", p.taxSaved, p.taxTarget)}
      ${progress("應急金", p.emergencySaved, p.emergencyTarget)}
      ${progress("你的買樓基金", p.houseSaved, goal)}
    `;

    if (goal !== null) {
      content += `<p class="hint">
        個人買樓目標＝你負責的首期＋你負責的買樓費用。
        稅款及應急金另外準備，不重複計入買樓基金。
      </p>`;

      if (p.target) {
        const start = Date.parse(A.today() + "T00:00:00Z");
        const end = Date.parse(p.target + "T00:00:00Z");
        const days = Math.ceil((end - start) / 86400000);
        const gap = Math.max(0, goal - (p.houseSaved || 0));

        if (days > 0) {
          const months = Math.max(1, Math.ceil(days / 30.4375));
          content += `
            <div class="stat">
              距離目標 ${days} 日，約 ${months} 個月
              <strong>每月需再儲 ${A.money(Math.ceil(gap / months))}</strong>
            </div>
            <p class="hint">
              這是買樓基金缺口的平均分攤，不是可行性保證。
              未計投資回報、未到帳花紅，以及稅款和應急金缺口。
            </p>`;
        } else {
          content += `<div class="notice warning">
            目標日期已到，請檢查是否需要更新。
          </div>`;
        }
      }
    } else {
      content += `<div class="notice">
        請填寫樓價、按揭額、首期比例及個人買樓費用，
        才能計算買樓目標。
      </div>`;
    }

    return A.card("資金準備進度", content);
  }

  function mortgageCard(p) {
    if (!has(p, ["loan", "rate", "years"]) || p.years <= 0) {
      return A.card("按揭供款能力", `
        <p>請先填寫按揭額、年利率及還款年期。</p>
        <p class="hint">留空代表未確認，不會當作零息。</p>
      `);
    }

    const monthly = payment(p.loan, p.rate, p.years);

    let content = `
      <p>每月等額本息供款估算</p>
      <div class="amount">${A.money(monthly)}</div>
      <p class="hint">
        假設利率在整段還款期維持不變；
        不包含未加進貸款本金的保費或其他費用。
      </p>
    `;

    const keys = [
      "income", "family", "car", "personal",
      "taxMonthly", "otherHousing", "keepSaving"
    ];

    if (has(p, keys)) {
      const living = p.family + p.car + p.personal +
        p.taxMonthly + p.otherHousing;

      const afterMortgage = p.income - living - monthly;
      const afterSaving = afterMortgage - p.keepSaving;
      const housing = monthly + p.otherHousing;

      const ratio = p.income > 0
        ? housing / p.income * 100 : null;

      content += `
        <div class="divider"></div>
        <p>供樓及日常預算後餘額：
          <strong>${A.money(afterMortgage)}</strong>
        </p>
        <p>再扣除希望儲蓄額後：
          <strong class="${afterSaving < 0 ? "danger-text" : "good"}">
            ${A.money(afterSaving)}
          </strong>
        </p>
        <p>你的住屋支出佔固定月薪：
          <strong>${ratio === null ? "無法計算" : ratio.toFixed(1) + "%"}</strong>
        </p>
        <div class="notice ${afterSaving < 0 ? "warning" : ""}">
          ${afterSaving < 0
            ? "目前月薪不足以同時支持此供款、生活預算及儲蓄目標。"
            : "按已填預算有剩餘，但仍須核實支出是否完整及貸款條款。"}
        </div>
      `;

      if (ratio !== null && ratio > 50) {
        content += `<p class="warning">
          住屋支出超過個人月薪50%的規劃上限。
        </p>`;
      }
    } else {
      content += `<p class="hint">
        請填齊買樓後每月預算，才可檢查生活負擔；
        確定沒有的項目請填0。
      </p>`;
    }

    if (p.stressRate !== null) {
      const stressed = payment(p.loan, p.stressRate, p.years);
      content += `
        <div class="divider"></div>
        <h3>利率情境比較</h3>
        <p>年利率 ${A.escape(p.stressRate)}%：
          <strong>${A.money(stressed)}／月</strong>
        </p>
        <p class="hint">
          是同一本金及年期的比較，不代表離職後的實際條款。
        </p>`;
    }

    return A.card("按揭供款能力", content);
  }

  function inputField(p, field) {
    const [key, label, type] = field;
    let value = p[key];

    if (type === "money" && value !== null) value /= 100;
    if (value === null) value = "";

    return `<div class="field">
      <label for="plan-${key}">${A.escape(label)}</label>
      <input
        id="plan-${key}"
        name="${key}"
        type="${type === "date" ? "date" : "text"}"
        ${type === "date" ? "" : 'inputmode="decimal"'}
        value="${A.escape(value)}"
        placeholder="未設定">
    </div>`;
  }

  function houseView() {
    const p = values();

    return goalCard(p) +
      mortgageCard(p) +
      `<form id="house-form">
        ${definitions.map((group) => A.card(
          group.title,
          `<p class="hint">${A.escape(group.hint)}</p>` +
          group.fields.map((field) => inputField(p, field)).join("")
        )).join("")}
        <button class="primary full" type="submit">
          儲存並重新計算
        </button>
      </form>
      <div class="notice">
        修改表格後，按「儲存並重新計算」才會更新上方結果。
        支付稅款或動用基金後，亦需相應調整預留金額。
      </div>`;
  }

  document.addEventListener("submit", async (event) => {
    if (event.target.id !== "house-form") return;
    event.preventDefault();

    const button = event.target.querySelector('button[type="submit"]');
    button.disabled = true;

    try {
      const form = new FormData(event.target);
      const plan = {};

      for (const [key, label, type] of fields) {
        const raw = String(form.get(key) ?? "").trim();

        if (raw === "") {
          plan[key] = type === "date" ? "" : null;
          continue;
        }

        if (type === "date") {
          if (!validDate(raw)) throw new Error("請填寫有效目標日期。");
          plan[key] = raw;
          continue;
        }

        if (type === "money") {
          plan[key] = A.cents(raw);
          continue;
        }

        if (!/^\d+(\.\d{1,4})?$/.test(raw)) {
          throw new Error(label + "格式不正確。");
        }

        const number = Number(raw);

        if (!Number.isFinite(number) || number > 100) {
          throw new Error(label + "超出此試算支援範圍。");
        }

        if (type === "years" &&
            (!Number.isInteger(number) || number < 1 || number > 50)) {
          throw new Error("還款年期請填1至50的整數。");
        }

        plan[key] = number;
      }

      if (has(plan, ["price", "loan"]) && plan.loan > plan.price) {
        throw new Error("此版本要求按揭本金不高於樓價。");
      }

      if (plan.price !== null && plan.price <= 0) {
        throw new Error("目標樓價必須大於零。");
      }

      const assigned = allocated(plan);
      const available = netFunds();

      if (assigned > Math.max(0, available)) {
        throw new Error(
          "分配總額 " + A.money(assigned) +
          " 超過帳戶可用淨資金。" +
          "請先建立帳戶及正確結餘，或調低預留金額。"
        );
      }

      const next = A.state;
      next.plan = plan;
      await A.commit(next);
      A.notify("買樓計劃已保存至本機。");
      window.scrollTo(0, 0);
    } catch (error) {
      alert(error.message);
    } finally {
      button.disabled = false;
    }
  });

  A.register("house", houseView);
})();
