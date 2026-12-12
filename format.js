/* 買樓管家：金額千位分隔 v0.2
   畫面保留逗號，FormData 提交時移除逗號。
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
    return String(value).replace(/[,，]/g, "").trim();
  }

  function formatted(value) {
    const raw = plain(value);

    // 保留未完成的輸入，例如負號或小數點。
    // 其他無效字元交由原有金額驗證處理。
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

  document.addEventListener("input", (event) => {
    if (!isMoneyInput(event.target) || event.isComposing) {
      return;
    }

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

  /*
    核心修正：
    每次 new FormData(form) 建立提交資料時，
    直接把金額欄位轉成不含逗號的數字字串。
    不依賴畫面何時重新格式化。
  */
  document.addEventListener("formdata", (event) => {
    const form = event.target;

    if (!(form instanceof HTMLFormElement)) return;

    form.querySelectorAll(selector).forEach((input) => {
      if (
        input.name &&
        !input.disabled &&
        event.formData.has(input.name)
      ) {
        event.formData.set(input.name, plain(input.value));
      }
    });
  }, true);

  /*
    額外相容處理：
    提交事件開始時先移除畫面逗號。
    使用 setTimeout，而非 queueMicrotask，
    等本次同步提交處理完成後才恢復顯示格式。
  */
  document.addEventListener("submit", (event) => {
    const form = event.target;

    if (!(form instanceof HTMLFormElement)) return;

    const inputs = [...form.querySelectorAll(selector)];

    inputs.forEach((input) => {
      input.value = plain(input.value);
    });

    setTimeout(() => {
      inputs.forEach((input) => {
        if (input.isConnected) {
          formatInput(input);
        }
      });
    }, 0);
  }, true);

  function start() {
    formatAll();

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
