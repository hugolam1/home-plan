/* 買樓管家：金額輸入千位分隔
   只處理顯示，提交前還原為計算用的純數字。
*/
(() => {
  "use strict";

  const moneyPlanFields = [
    "price", "loan", "fees",
    "taxTarget", "emergencyTarget",
    "taxSaved", "emergencySaved", "houseSaved",
    "income", "family", "car", "personal",
    "taxMonthly", "otherHousing", "keepSaving"
  ];

  const selector = [
    "#tx-amount",
    "#opening",
    'input[id^="manage-opening-"]',
    'input[id^="budget-"]',
    ...moneyPlanFields.map((key) => "#plan-" + key)
  ].join(",");

  function isMoneyInput(element) {
    return element instanceof HTMLInputElement &&
      element.matches(selector);
  }

  function plain(value) {
    return String(value).replace(/[,，]/g, "");
  }

  function formatted(value) {
    const raw = plain(value);

    // 容許輸入中的負號、小數點及小數部分。
    // 無效文字不自動刪除，交由原本驗證提示。
    if (!/^-?\d*(?:\.\d*)?$/.test(raw)) {
      return value;
    }

    const negative = raw.startsWith("-");
    const unsigned = negative ? raw.slice(1) : raw;
    const dot = unsigned.indexOf(".");

    const integer = dot === -1
      ? unsigned
      : unsigned.slice(0, dot);

    const decimal = dot === -1
      ? ""
      : unsigned.slice(dot);

    const grouped = integer.replace(
      /\B(?=(\d{3})+(?!\d))/g,
      ","
    );

    return (negative ? "-" : "") + grouped + decimal;
  }

  function positionAfterCharacters(value, count) {
    if (count <= 0) return 0;

    let seen = 0;

    for (let index = 0; index < value.length; index++) {
      if (value[index] !== "," && value[index] !== "，") {
        seen++;
      }

      if (seen >= count) return index + 1;
    }

    return value.length;
  }

  function formatInput(input, preserveCaret = false) {
    const before = input.value;
    const after = formatted(before);

    if (before === after) return;

    const start = input.selectionStart;
    const end = input.selectionEnd;

    const startCount = start === null
      ? null
      : plain(before.slice(0, start)).length;

    const endCount = end === null
      ? null
      : plain(before.slice(0, end)).length;

    input.value = after;

    if (
      preserveCaret &&
      document.activeElement === input &&
      startCount !== null &&
      endCount !== null
    ) {
      input.setSelectionRange(
        positionAfterCharacters(after, startCount),
        positionAfterCharacters(after, endCount)
      );
    }
  }

  function formatAll() {
    document.querySelectorAll(selector).forEach((input) => {
      formatInput(input, document.activeElement === input);
    });
  }

  // 輸入及貼上時即時加上千位分隔。
  document.addEventListener("input", (event) => {
    if (!isMoneyInput(event.target) || event.isComposing) return;
    formatInput(event.target, true);
  });

  document.addEventListener("compositionend", (event) => {
    if (isMoneyInput(event.target)) {
      formatInput(event.target, true);
    }
  });

  document.addEventListener("focusout", (event) => {
    if (isMoneyInput(event.target)) {
      formatInput(event.target);
    }
  });

  // 捕獲階段先移除逗號，讓現有 FormData 及金額驗證正常運作。
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;

    const inputs = [...form.querySelectorAll(selector)];

    inputs.forEach((input) => {
      input.value = plain(input.value);
    });

    // 若驗證失敗或取消儲存，仍把留在畫面的欄位格式化。
    queueMicrotask(() => {
      inputs.forEach((input) => {
        if (input.isConnected) formatInput(input);
      });
    });
  }, true);

  function start() {
    formatAll();

    // 切換頁面或儲存後，介面會重新產生；新欄位也要格式化。
    const content = document.getElementById("content");

    if (content) {
      const observer = new MutationObserver(formatAll);

      observer.observe(content, {
        childList: true,
        subtree: true
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
