const state = {
  bank: {},
  pdfExplanations: new Map(),
  allQuestions: [],
  currentQuestions: [],
  wrongQuestions: [],
  correctCount: 0,
  currentIndex: 0,
  answered: false,
  currentAnswer: "",
  explanationSource: "pdf",
  wrongDownloadUrl: "",
};

const els = {
  chapterCount: document.querySelector("#chapter-count"),
  questionCount: document.querySelector("#question-count"),
  wrongCount: document.querySelector("#wrong-count"),
  chapterSelect: document.querySelector("#chapter-select"),
  shuffleToggle: document.querySelector("#shuffle-toggle"),
  themeToggle: document.querySelector("#theme-toggle"),
  resetProgressBtn: document.querySelector("#reset-progress-btn"),
  startBtn: document.querySelector("#start-btn"),
  loading: document.querySelector("#loading"),
  quiz: document.querySelector("#quiz"),
  summary: document.querySelector("#summary"),
  chapterLabel: document.querySelector("#chapter-label"),
  progressLabel: document.querySelector("#progress-label"),
  progressBar: document.querySelector("#progress-bar"),
  answeredCount: document.querySelector("#answered-count"),
  remainingCount: document.querySelector("#remaining-count"),
  correctCount: document.querySelector("#correct-count"),
  sessionWrongCount: document.querySelector("#session-wrong-count"),
  accuracyRate: document.querySelector("#accuracy-rate"),
  questionTitle: document.querySelector("#question-title"),
  options: document.querySelector("#options"),
  feedback: document.querySelector("#feedback"),
  explanationPanel: document.querySelector("#explanation-panel"),
  explanationText: document.querySelector("#explanation-text"),
  explanationSourceButtons: document.querySelectorAll("[data-explanation-source]"),
  submitBtn: document.querySelector("#submit-btn"),
  nextBtn: document.querySelector("#next-btn"),
  summaryCopy: document.querySelector("#summary-copy"),
  wrongList: document.querySelector("#wrong-list"),
  downloadWrongLink: document.querySelector("#download-wrong-link"),
  wrongFileNote: document.querySelector("#wrong-file-note"),
  retryWrongBtn: document.querySelector("#retry-wrong-btn"),
  restartBtn: document.querySelector("#restart-btn"),
};

const themeKey = "se-regressor-theme";
const progressKey = "se-regressor-progress-v3";

function normalizeQuestion(chapter, question) {
  const questionNo = question.questionNo || question.question_no || extractQuestionNo(question.topic);
  const id = question.id || (questionNo ? `${chapter}-${questionNo}` : "");
  const pdfRecord = id ? state.pdfExplanations.get(id) : null;
  const originalExplanation = question.originalExplanation || question.original_explanation || question.explanation || "";
  const pdfExplanation =
    question.pdfExplanation ||
    question.pdf_explanation ||
    pdfRecord?.explanation ||
    pdfRecord?.pdf_explanation_full ||
    "";

  return {
    ...question,
    chapter,
    id,
    questionNo,
    topic: question.topic,
    answer: normalizeAnswer(question.answer),
    options: question.options,
    explanation: pdfExplanation || originalExplanation,
    pdfExplanation,
    originalExplanation,
    pdfPages: question.pdfPages || pdfRecord?.pdf_pages || [],
  };
}

function extractQuestionNo(topic) {
  const match = String(topic || "").match(/^\s*(\d+)\./);
  return match ? Number(match[1]) : null;
}

function shuffle(items) {
  const cloned = [...items];
  for (let i = cloned.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cloned[i], cloned[j]] = [cloned[j], cloned[i]];
  }
  return cloned;
}

function optionLetter(option) {
  return option.trim().charAt(0).toUpperCase();
}

function normalizeAnswer(answer) {
  return [...new Set(String(answer).toUpperCase().match(/[A-Z]/g) || [])].sort().join("");
}

function selectedAnswer() {
  return [...els.options.querySelectorAll("input:checked")]
    .map((input) => input.value)
    .sort()
    .join("");
}

function selectAnswer(answer) {
  els.options.querySelectorAll("input").forEach((input) => {
    input.checked = answer.includes(input.value);
  });
}

function clearSavedProgress() {
  localStorage.removeItem(progressKey);
}

function saveProgress() {
  if (state.currentQuestions.length === 0) return;

  const progress = {
    savedAt: new Date().toISOString(),
    chapter: els.chapterSelect.value,
    shuffle: els.shuffleToggle.checked,
    explanationSource: state.explanationSource,
    currentQuestions: state.currentQuestions,
    wrongQuestions: state.wrongQuestions,
    correctCount: state.correctCount,
    currentIndex: state.currentIndex,
    answered: state.answered,
    currentAnswer: state.currentAnswer,
  };

  try {
    localStorage.setItem(progressKey, JSON.stringify(progress));
  } catch (error) {
    console.warn("保存刷题进度失败", error);
  }
}

function readSavedProgress() {
  try {
    const raw = localStorage.getItem(progressKey);
    if (!raw) return null;

    const progress = JSON.parse(raw);
    const valid =
      Array.isArray(progress.currentQuestions) &&
      progress.currentQuestions.length > 0 &&
      Number.isInteger(progress.currentIndex) &&
      progress.currentIndex >= 0 &&
      progress.currentIndex < progress.currentQuestions.length;

    return valid ? progress : null;
  } catch (error) {
    console.warn("读取刷题进度失败", error);
    clearSavedProgress();
    return null;
  }
}

function revokeWrongDownload() {
  if (state.wrongDownloadUrl) {
    URL.revokeObjectURL(state.wrongDownloadUrl);
    state.wrongDownloadUrl = "";
  }

  els.downloadWrongLink.removeAttribute("href");
  els.downloadWrongLink.removeAttribute("download");
  els.downloadWrongLink.classList.add("hidden");
  els.wrongFileNote.classList.add("hidden");
  els.wrongFileNote.textContent = "";
}

function hideExplanation() {
  els.explanationPanel.classList.add("hidden");
  els.explanationText.textContent = "";
}

function explanationForSource(question, source) {
  if (source === "original") {
    return question.originalExplanation || "";
  }

  return question.pdfExplanation || question.explanation || "";
}

function fallbackExplanation(question) {
  return question.pdfExplanation || question.originalExplanation || question.explanation || "";
}

function setExplanationSource(source) {
  state.explanationSource = source === "original" ? "original" : "pdf";
  updateExplanationSourceButtons(state.currentQuestions[state.currentIndex]);

  if (state.answered && state.currentQuestions[state.currentIndex]) {
    renderExplanation(state.currentQuestions[state.currentIndex]);
    saveProgress();
  }
}

function updateExplanationSourceButtons(question, activeSource = state.explanationSource) {
  els.explanationSourceButtons.forEach((button) => {
    const source = button.dataset.explanationSource;
    const hasText = question ? Boolean(explanationForSource(question, source)) : true;
    button.classList.toggle("active", source === activeSource);
    button.disabled = !hasText;
    button.setAttribute("aria-pressed", String(source === activeSource));
  });
}

function renderExplanation(question) {
  const selected = explanationForSource(question, state.explanationSource);
  let effectiveSource = state.explanationSource;
  if (!selected) {
    if (question.pdfExplanation) {
      effectiveSource = "pdf";
    } else if (question.originalExplanation) {
      effectiveSource = "original";
    }
  }
  els.explanationText.textContent = selected || fallbackExplanation(question) || "暂无解析。";
  updateExplanationSourceButtons(question, effectiveSource);
  els.explanationPanel.classList.remove("hidden");
}

function setVisible(view) {
  els.loading.classList.toggle("hidden", view !== "loading");
  els.quiz.classList.toggle("hidden", view !== "quiz");
  els.summary.classList.toggle("hidden", view !== "summary");
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  els.themeToggle.textContent = isDark ? "浅色" : "深色";
  els.themeToggle.setAttribute("aria-pressed", String(isDark));
}

function preferredTheme() {
  const saved = localStorage.getItem(themeKey);
  if (saved === "dark" || saved === "light") {
    return saved;
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function toggleTheme() {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem(themeKey, nextTheme);
  applyTheme(nextTheme);
}

function renderStats() {
  const chapters = Object.keys(state.bank);
  els.chapterCount.textContent = chapters.length;
  els.questionCount.textContent = state.allQuestions.length;
  els.wrongCount.textContent = state.wrongQuestions.length;
}

function renderSessionProgress() {
  const total = state.currentQuestions.length;
  const answered = state.currentIndex + (state.answered ? 1 : 0);
  const wrong = state.wrongQuestions.length;
  const correct = state.correctCount;
  const remaining = Math.max(total - answered, 0);
  const rate = answered === 0 ? 0 : Math.round((correct / answered) * 100);

  els.answeredCount.textContent = answered;
  els.remainingCount.textContent = remaining;
  els.correctCount.textContent = correct;
  els.sessionWrongCount.textContent = wrong;
  els.accuracyRate.textContent = `${rate}%`;
}

function renderAnsweredState(answer) {
  const question = state.currentQuestions[state.currentIndex];

  selectAnswer(answer);
  els.submitBtn.disabled = true;
  els.nextBtn.classList.remove("hidden");
  els.progressBar.style.width = `${Math.round(((state.currentIndex + 1) / state.currentQuestions.length) * 100)}%`;

  if (answer === question.answer) {
    els.feedback.textContent = "正确。";
    els.feedback.className = "feedback good";
  } else {
    els.feedback.textContent = `错误。正确答案：${question.answer}`;
    els.feedback.className = "feedback bad";
  }
  renderExplanation(question);
}

function renderChapterOptions() {
  const chapters = Object.keys(state.bank).sort((a, b) => Number(a) - Number(b));
  els.chapterSelect.innerHTML = "";

  const allOption = document.createElement("option");
  allOption.value = "all";
  allOption.textContent = "全部章节";
  els.chapterSelect.append(allOption);

  chapters.forEach((chapter) => {
    const option = document.createElement("option");
    option.value = chapter;
    option.textContent = `第 ${chapter} 章 (${state.bank[chapter].length} 题)`;
    els.chapterSelect.append(option);
  });
}

function renderQuestion(options = {}) {
  const question = state.currentQuestions[state.currentIndex];
  const total = state.currentQuestions.length;
  const current = state.currentIndex + 1;
  const inputType = question.answer.length > 1 ? "checkbox" : "radio";
  const shouldRestoreAnswer = options.restoreAnswer && state.answered;
  const restoredAnswer = shouldRestoreAnswer ? state.currentAnswer : "";

  state.answered = shouldRestoreAnswer;
  els.chapterLabel.textContent = `Chapter ${question.chapter}`;
  els.progressLabel.textContent = `${current} / ${total}`;
  els.progressBar.style.width = `${Math.round(((current - (shouldRestoreAnswer ? 0 : 1)) / total) * 100)}%`;
  els.questionTitle.textContent = question.topic;
  els.feedback.textContent = "";
  els.feedback.className = "feedback";
  hideExplanation();
  els.submitBtn.disabled = shouldRestoreAnswer;
  els.nextBtn.classList.toggle("hidden", !shouldRestoreAnswer);

  els.options.innerHTML = "";
  question.options.forEach((option) => {
    const letter = optionLetter(option);
    const label = document.createElement("label");
    label.className = "option";
    label.innerHTML = `
      <input type="${inputType}" name="answer" value="${letter}" />
      <span>${option}</span>
    `;
    els.options.append(label);
  });

  if (shouldRestoreAnswer) {
    renderAnsweredState(restoredAnswer);
  }
  renderSessionProgress();
}

function startPractice(questions, options = {}) {
  const source = els.shuffleToggle.checked ? shuffle(questions) : [...questions];
  state.currentQuestions = source;
  state.currentIndex = 0;
  state.wrongQuestions = [];
  state.correctCount = 0;
  state.answered = false;
  state.currentAnswer = "";
  renderStats();
  revokeWrongDownload();
  setVisible("quiz");
  renderQuestion();
  if (!options.skipSave) {
    saveProgress();
  }
}

function startFromSelection() {
  const chapter = els.chapterSelect.value;
  const questions =
    chapter === "all"
      ? state.allQuestions
      : state.bank[chapter].map((question) => normalizeQuestion(chapter, question));

  if (questions.length > 0) {
    startPractice(questions);
  }
}

function submitAnswer() {
  if (state.answered) return;

  const question = state.currentQuestions[state.currentIndex];
  const answer = selectedAnswer();

  if (!answer) {
    els.feedback.textContent = "请选择一个答案。";
    els.feedback.className = "feedback bad";
    return;
  }

  state.answered = true;
  state.currentAnswer = answer;
  els.submitBtn.disabled = true;
  els.nextBtn.classList.remove("hidden");
  els.progressBar.style.width = `${Math.round(((state.currentIndex + 1) / state.currentQuestions.length) * 100)}%`;

  if (answer === question.answer) {
    state.correctCount += 1;
    els.feedback.textContent = "正确。";
    els.feedback.className = "feedback good";
  } else {
    state.wrongQuestions.push({ ...question, userAnswer: answer });
    renderStats();
    els.feedback.textContent = `错误。正确答案：${question.answer}`;
    els.feedback.className = "feedback bad";
  }
  renderExplanation(question);
  renderSessionProgress();
  saveProgress();
}

function nextQuestion() {
  if (state.currentIndex < state.currentQuestions.length - 1) {
    state.currentIndex += 1;
    state.answered = false;
    state.currentAnswer = "";
    renderQuestion();
    saveProgress();
    return;
  }

  clearSavedProgress();
  renderSummary();
}

function renderSummary() {
  const total = state.currentQuestions.length;
  const wrong = state.wrongQuestions.length;
  const correct = total - wrong;
  const rate = total === 0 ? 0 : Math.round((correct / total) * 100);

  els.summaryCopy.textContent = `共完成 ${total} 题，答对 ${correct} 题，正确率 ${rate}%。`;
  els.retryWrongBtn.disabled = wrong === 0;
  els.wrongList.innerHTML = "";
  revokeWrongDownload();

  if (wrong === 0) {
    const empty = document.createElement("p");
    empty.className = "message";
    empty.textContent = "本轮没有错题。";
    els.wrongList.append(empty);
  } else {
    createWrongQuestionBank();
    state.wrongQuestions.forEach((question, index) => {
      const card = document.createElement("article");
      card.className = "wrong-card";
      card.innerHTML = `
        <strong>${index + 1}. Chapter ${question.chapter}</strong>
        <p>${question.topic}</p>
        <p>你的答案：${question.userAnswer}；正确答案：${question.answer}</p>
      `;
      if (question.explanation) {
        const details = document.createElement("details");
        details.className = "wrong-explanation";
        const summary = document.createElement("summary");
        summary.textContent = "解析";
        const explanation = document.createElement("div");
        explanation.textContent = question.explanation;
        details.append(summary, explanation);
        card.append(details);
      }
      els.wrongList.append(card);
    });
  }

  setVisible("summary");
}

function restoreProgress(progress) {
  state.currentQuestions = progress.currentQuestions.map((question) =>
    normalizeQuestion(question.chapter, question),
  );
  state.wrongQuestions = Array.isArray(progress.wrongQuestions)
    ? progress.wrongQuestions.map((question) => normalizeQuestion(question.chapter, question))
    : [];
  state.correctCount = Number(progress.correctCount) || 0;
  state.currentIndex = progress.currentIndex;
  state.answered = Boolean(progress.answered);
  state.currentAnswer = normalizeAnswer(progress.currentAnswer || "");
  state.explanationSource = progress.explanationSource === "original" ? "original" : "pdf";

  if ([...els.chapterSelect.options].some((option) => option.value === progress.chapter)) {
    els.chapterSelect.value = progress.chapter;
  }
  els.shuffleToggle.checked = Boolean(progress.shuffle);

  renderStats();
  revokeWrongDownload();
  setVisible("quiz");
  renderQuestion({ restoreAnswer: true });
}

function resetProgress() {
  clearSavedProgress();
  startFromSelection();
}

function createWrongQuestionBank() {
  const wrongBank = state.wrongQuestions.map((question) => [
    question.chapter,
    {
      topic: question.topic,
      answer: question.answer,
      options: question.options,
      explanation: question.explanation,
      pdfExplanation: question.pdfExplanation,
      originalExplanation: question.originalExplanation,
    },
  ]);
  const blob = new Blob([JSON.stringify(wrongBank, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const timestamp = new Date()
    .toISOString()
    .slice(0, 19)
    .replace(/[-:T]/g, "")
    .replace(/^(\d{8})(\d{6})$/, "$1_$2");
  const filename = `incorrect_${timestamp}.json`;

  state.wrongDownloadUrl = URL.createObjectURL(blob);
  els.downloadWrongLink.href = state.wrongDownloadUrl;
  els.downloadWrongLink.download = filename;
  els.downloadWrongLink.classList.remove("hidden");
  els.wrongFileNote.textContent = `已生成错题题库：${filename}。下载后可用 python3 se_regressor.py ${filename} 开启下一轮 Epoch。`;
  els.wrongFileNote.classList.remove("hidden");
  setTimeout(() => els.downloadWrongLink.click(), 0);
}

async function loadBank() {
  try {
    const response = await fetch("./tiku.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    state.bank = await response.json();
    await loadPdfExplanations();
    state.allQuestions = Object.entries(state.bank).flatMap(([chapter, questions]) =>
      questions.map((question) => normalizeQuestion(chapter, question)),
    );
    renderChapterOptions();
    renderStats();
    const savedProgress = readSavedProgress();
    if (savedProgress) {
      restoreProgress(savedProgress);
    } else {
      setVisible("quiz");
      startFromSelection();
    }
  } catch (error) {
    els.loading.textContent =
      "题库读取失败。请通过本地 HTTP 服务打开页面，例如：python -m http.server 8000";
    console.error(error);
  }
}

async function loadPdfExplanations() {
  try {
    const response = await fetch("./output/pdf/tiku_pdf_explanations.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const payload = await response.json();
    const records = Array.isArray(payload.records) ? payload.records : [];
    state.pdfExplanations = new Map(records.map((record) => [record.id, record]));
  } catch (error) {
    state.pdfExplanations = new Map();
    console.warn("PDF解析读取失败，已回退到原题库解析", error);
  }
}

els.startBtn.addEventListener("click", startFromSelection);
els.themeToggle.addEventListener("click", toggleTheme);
els.resetProgressBtn.addEventListener("click", resetProgress);
els.submitBtn.addEventListener("click", submitAnswer);
els.nextBtn.addEventListener("click", nextQuestion);
els.restartBtn.addEventListener("click", startFromSelection);
els.explanationSourceButtons.forEach((button) => {
  button.addEventListener("click", () => setExplanationSource(button.dataset.explanationSource));
});
els.retryWrongBtn.addEventListener("click", () => {
  if (state.wrongQuestions.length > 0) {
    startPractice(state.wrongQuestions);
  }
});

applyTheme(preferredTheme());
loadBank();
