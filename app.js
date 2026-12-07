"use strict";

/* ---------- Constants ---------- */
const MAX_ABOUT = 200;               // must match maxlength on the textarea
const WARN_RATIO = 0.9;              // counter turns red at 90% of the limit
const MIN_PASSWORD = 8;
const MIN_ACCEPTED_STRENGTH = 3;     // score 3 = "Good"; weaker passwords are rejected
const SUCCESS_SECONDS = 8;           // how long the success message stays visible
const STRENGTH_LABELS = ["Very weak", "Weak", "Fair", "Good", "Strong", "Very strong"];
const REQUIRED_IDS = ["regForm", "success", "successText", "countdown", "dismissSuccess", "password", "confirm", "about",
  "aboutCount", "strengthBar", "strengthLabel", "interestGroup", "chipList", "chipEmpty", "chipCount", "interests-error",
  "tablist", "submitBtn", "formHint"];

// Custom messages shown beside each invalid field, keyed by the browser's validity state.
const MESSAGES = {
  fullName: { valueMissing: "Please enter your full name.", patternMismatch: "Use at least 3 letters. Only letters, spaces, apostrophes and hyphens are allowed." },
  email: { valueMissing: "Please enter your email address.", typeMismatch: "Enter a valid email such as name@example.com." },
  age: { valueMissing: "Please enter your age.", badInput: "Age must be a number." },
  track: { valueMissing: "Please choose a track." },
  password: { valueMissing: "Please create a password." },
  confirm: { valueMissing: "Please confirm your password." },
  terms: { valueMissing: "You must accept the terms to register." },
  phone: { patternMismatch: "Enter 10 to 15 digits, optionally starting with +." }
};

/* ---------- State ---------- */
let interestsTouched = false;
let countdownTimer = null;
let activeModal = null;

/* ---------- Helpers ---------- */
const $ = (id) => document.getElementById(id);
const fields = () => [...$("regForm").querySelectorAll("[data-validate]")];
const interestBoxes = () => [...$("regForm").querySelectorAll('input[name="interest"]')];
const selectedInterests = () => interestBoxes().filter((box) => box.checked).map((box) => box.value);

// Creates an element with text only. textContent never runs HTML, so user data cannot inject markup.
function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

/* ---------- Password strength ---------- */
function passwordScore(value) {
  return [
    value.length >= MIN_PASSWORD,
    value.length >= 12,
    /[a-z]/.test(value) && /[A-Z]/.test(value),
    /\d/.test(value),
    /[^A-Za-z0-9]/.test(value)
  ].filter(Boolean).length;
}

function passwordProblem(value) {
  if (!value) return ""; // the required rule reports an empty field
  if (value.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (passwordScore(value) < MIN_ACCEPTED_STRENGTH) return "Too easy to guess. Mix upper and lower case letters, numbers or symbols.";
  return "";
}

function updateStrength() {
  const value = $("password").value;
  const score = value ? passwordScore(value) : 0;
  $("strengthBar").dataset.level = String(score);
  $("strengthLabel").textContent = value ? `Password strength: ${STRENGTH_LABELS[score]}` : "Password strength: not set";
}

/* ---------- Validation ---------- */
// Returns the error message for one field, or "" when the field is valid.
function getMessage(field) {
  if (field.id === "password") field.setCustomValidity(passwordProblem(field.value));
  if (field.id === "confirm") {
    field.setCustomValidity(field.value && field.value !== $("password").value ? "Passwords do not match." : "");
  }
  const { validity } = field;
  if (validity.valid) return "";
  if (validity.customError) return field.validationMessage;
  if (validity.rangeUnderflow || validity.rangeOverflow) return `Enter a value between ${field.min} and ${field.max}.`;
  const custom = MESSAGES[field.id] ?? {};
  const key = Object.keys(custom).find((name) => validity[name]);
  return key ? custom[key] : field.validationMessage || "This field is not valid.";
}

function showFieldState(field) {
  const message = getMessage(field);
  $(`${field.id}-error`).textContent = message;
  field.setAttribute("aria-invalid", String(message !== ""));
  return message;
}

const interestsMessage = () => (selectedInterests().length ? "" : "Choose at least one interest.");
const showInterestsMessage = () => { $("interests-error").textContent = interestsTouched ? interestsMessage() : ""; };
const isFormValid = () => fields().every((field) => getMessage(field) === "") && interestsMessage() === "";

// Marks a tab with "!" when a field inside its panel has been touched and is invalid.
function updateTabFlags() {
  $("tablist").querySelectorAll('[role="tab"]').forEach((tab) => {
    const panel = document.querySelector(`[data-panel="${tab.dataset.tab}"]`);
    const bad = [...panel.querySelectorAll("[data-validate]")].some((f) => f.dataset.touched && getMessage(f) !== "");
    tab.dataset.invalid = String(bad);
  });
}

function refreshUi() {
  const valid = isFormValid();
  $("submitBtn").disabled = !valid;
  $("formHint").textContent = valid ? "All set. You can register now." : "Complete all required fields to enable Register.";
  updateTabFlags();
}

/* ---------- Textarea counter and interests list ---------- */
function updateCounter() {
  const length = $("about").value.length;
  $("aboutCount").textContent = `${length} / ${MAX_ABOUT}`;
  $("aboutCount").classList.toggle("warn", length >= MAX_ABOUT * WARN_RATIO);
}

function chipItem(skill) {
  const item = el("li", "", "chip");
  const remove = el("button", "\u00D7", "chip-remove");
  remove.type = "button";
  remove.dataset.skill = skill;
  remove.setAttribute("aria-label", `Remove ${skill}`);
  item.append(el("span", skill), remove);
  return item;
}

function renderChips() {
  const selected = selectedInterests();
  $("chipList").replaceChildren(...selected.map(chipItem));
  $("chipEmpty").hidden = selected.length > 0;
  $("chipCount").textContent = `${selected.length} selected`;
}

/* ---------- Tabs (reusable: driven by data-tab / data-panel) ---------- */
function selectTab(tab, moveFocus = false) {
  $("tablist").querySelectorAll('[role="tab"]').forEach((item) => {
    const active = item === tab;
    item.setAttribute("aria-selected", String(active));
    item.tabIndex = active ? 0 : -1;
    document.querySelector(`[data-panel="${item.dataset.tab}"]`).hidden = !active;
  });
  if (moveFocus) tab.focus();
}

function onTabClick(event) {
  const tab = event.target.closest('[role="tab"]');
  if (tab) selectTab(tab);
}

function onTabKey(event) {
  const tabs = [...$("tablist").querySelectorAll('[role="tab"]')];
  const index = tabs.indexOf(event.target.closest('[role="tab"]'));
  if (index === -1) return;
  const steps = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 };
  if (!(event.key in steps)) return;
  event.preventDefault();
  selectTab(tabs[(steps[event.key] + tabs.length) % tabs.length], true);
}

/* ---------- Modal (built and removed with the DOM API) ---------- */
function trapFocus(event, controls) {
  if (event.key === "Escape") { closeModal(true); return; }
  if (event.key !== "Tab") return;
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

function closeModal(returnFocus) {
  if (!activeModal) return;
  const { overlay, opener } = activeModal;
  overlay.remove();
  activeModal = null;
  document.querySelector("main").inert = false;
  if (returnFocus) opener.focus();
}

function openModal({ title, rows, confirmText, onConfirm, opener }) {
  closeModal(false);
  const overlay = el("div", "", "modal-overlay");
  const dialog = el("div", "", "modal");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "modalTitle");
  const heading = el("h2", title);
  heading.id = "modalTitle";
  const list = el("dl", "", "summary");
  rows.forEach(([label, value]) => list.append(el("dt", label), el("dd", value)));
  const cancel = el("button", "Edit details", "btn secondary");
  const confirm = el("button", confirmText, "btn");
  cancel.type = "button";
  confirm.type = "button";
  const actions = el("div", "", "actions");
  actions.append(cancel, confirm);
  dialog.append(heading, list, actions);
  overlay.append(dialog);
  document.body.append(overlay);
  document.querySelector("main").inert = true;
  activeModal = { overlay, opener };

  cancel.addEventListener("click", () => closeModal(true));
  confirm.addEventListener("click", () => { closeModal(false); onConfirm(); });
  overlay.addEventListener("click", (event) => { if (event.target === overlay) closeModal(true); });
  overlay.addEventListener("keydown", (event) => trapFocus(event, [cancel, confirm]));
  confirm.focus();
}

/* ---------- Success message with countdown ---------- */
function stopCountdown() { clearInterval(countdownTimer); countdownTimer = null; }
function hideSuccess() { stopCountdown(); $("success").hidden = true; }

function showSuccess(name) {
  let remaining = SUCCESS_SECONDS;
  stopCountdown();
  $("successText").textContent = `Thank you, ${name}! Your registration was received.`;
  $("countdown").textContent = `This message closes in ${remaining}s.`;
  $("success").hidden = false;
  $("success").focus();
  countdownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) { hideSuccess(); return; }
    $("countdown").textContent = `This message closes in ${remaining}s.`;
  }, 1000);
}

/* ---------- Event handlers ---------- */
function onInput(event) {
  const { target } = event;
  if (target.id === "about") updateCounter();
  if (target.id === "password") {
    updateStrength();
    if ($("confirm").dataset.touched) showFieldState($("confirm")); // the match result may have changed
  }
  if (target.name === "interest") {
    interestsTouched = true;
    renderChips();
    showInterestsMessage();
  }
  if (target.matches("[data-validate]")) {
    if (target.matches("select, [type='checkbox']")) target.dataset.touched = "true"; // no blur needed for these
    if (target.dataset.touched) showFieldState(target);
  }
  refreshUi();
}

function onFocusOut(event) {
  const { target } = event;
  if (!target.matches("[data-validate]")) return;
  target.dataset.touched = "true";
  showFieldState(target);
  refreshUi();
}

// Event delegation: one listener handles every remove button, including ones created later.
function onChipClick(event) {
  const button = event.target.closest("button[data-skill]");
  if (!button) return;
  const box = interestBoxes().find((item) => item.value === button.dataset.skill);
  if (!box) return;
  box.checked = false;
  interestsTouched = true;
  renderChips();
  showInterestsMessage();
  refreshUi();
  box.focus();
}

function onSubmit(event) {
  event.preventDefault();
  fields().forEach((field) => { field.dataset.touched = "true"; showFieldState(field); });
  interestsTouched = true;
  showInterestsMessage();
  refreshUi();

  const firstBad = fields().find((field) => getMessage(field) !== "");
  if (firstBad || interestsMessage() !== "") {
    const panel = firstBad?.closest("[data-panel]");
    if (panel) selectTab(document.querySelector(`[data-tab="${panel.dataset.panel}"]`));
    (firstBad ?? interestBoxes()[0]).focus();
    return;
  }

  const { fullName, email, track, level } = Object.fromEntries(new FormData(event.target));
  openModal({
    title: "Confirm your registration",
    rows: [
      ["Name", fullName.trim()],
      ["Email", email],
      ["Track", $("track").selectedOptions[0].textContent],
      ["Interests", selectedInterests().join(", ")],
      ["Experience", level]
    ],
    confirmText: "Confirm and register",
    opener: $("submitBtn"),
    onConfirm: () => {
      event.target.reset(); // the reset handler clears the old UI state
      showSuccess(fullName.trim());
    }
  });
}

// Runs after every reset: clears generated messages and restores the original state.
function resetUi() {
  fields().forEach((field) => {
    delete field.dataset.touched;
    field.setCustomValidity("");
    field.removeAttribute("aria-invalid");
    $(`${field.id}-error`).textContent = "";
  });
  interestsTouched = false;
  showInterestsMessage();
  updateCounter();
  updateStrength();
  renderChips();
  selectTab($("tablist").querySelector('[role="tab"]'));
  closeModal(false);
  refreshUi();
}

function onReset() {
  hideSuccess();
  setTimeout(resetUi, 0); // the browser restores the values after this event, so wait one tick
}

function init() {
  const missing = REQUIRED_IDS.filter((id) => !$(id));
  if (!missing.length) missing.push(...fields().map((f) => `${f.id}-error`).filter((id) => !$(id)));
  if (missing.length) {
    const notice = el("p", "This page could not load correctly. Please refresh or contact the site owner.", "error");
    document.body.prepend(notice);
    console.error("Missing elements:", missing.join(", "));
    return;
  }
  const form = $("regForm");
  form.addEventListener("input", onInput);
  form.addEventListener("change", onInput);
  form.addEventListener("focusout", onFocusOut);
  form.addEventListener("submit", onSubmit);
  form.addEventListener("reset", onReset);
  $("chipList").addEventListener("click", onChipClick);
  $("tablist").addEventListener("click", onTabClick);
  $("tablist").addEventListener("keydown", onTabKey);
  $("dismissSuccess").addEventListener("click", hideSuccess);
  resetUi();
}

init(); // the script uses defer, so the HTML is already parsed when this runs
