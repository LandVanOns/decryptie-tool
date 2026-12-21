/** Look up an element by id and check its type, so a renamed id fails at load, not on click. */
export const byId = <T extends HTMLElement>(id: string, type: new () => T): T => {
  const el = document.getElementById(id)
  if (!(el instanceof type)) throw new Error(`#${id} is missing or not a ${type.name}`)
  return el
}

/** The value of the checked radio button in a group. */
export const checked = <T extends string>(name: string): T =>
  document.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)!.value as T

export const setChecked = (name: string, value: string): void => {
  document.querySelector<HTMLInputElement>(`input[name=${name}][value=${value}]`)!.checked = true
}

export const show = (el: HTMLElement, visible: boolean): void => {
  el.classList.toggle("hidden", !visible)
}
