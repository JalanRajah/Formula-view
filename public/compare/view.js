const stage = document.querySelector('#stage')
const slider = document.querySelector('#split')
const choices = [...document.querySelectorAll('nav button')]
const presets = document.querySelectorAll('[data-at]')
const shots = [...document.querySelectorAll('.shot')]
function refresh() {
  const x = slider.valueAsNumber
  stage.style.setProperty('--split', x + '%')
  stage.classList.toggle('single', x === 0 || x === 100)
  stage.querySelector('.old').hidden = x * stage.clientWidth < 9300
  stage.querySelector('.new').hidden = (100 - x) * stage.clientWidth < 9300
  slider.setAttribute('aria-valuetext', '旧版 ' + x + '%，新版 ' + (100 - x) + '%')
  presets.forEach((btn) => btn.setAttribute('aria-pressed', String(Number(btn.dataset.at) === x)))
}
function select(id) {
  const shot = shots.find((item) => item.dataset.id === id) || shots[0]
  const group = Number(shot.dataset.street)
  shots.forEach((item) => (item.hidden = item !== shot))
  choices.forEach((item, i) => (item.hidden = shots[i].dataset.street !== shot.dataset.street))
  chapters.forEach((item) =>
    item.setAttribute('aria-pressed', String(item.dataset.group === shot.dataset.street))
  )
  const pair = [
    [1, 2],
    [3, 4],
    [6, 7],
  ][group]
  stage.style.aspectRatio = ['16/9', '2/1', '128/66'][group]
  stage.querySelector('.old').textContent = 'V' + pair[0] + '　旧版'
  stage.querySelector('.new').textContent = 'V' + pair[1] + '　新版'
  document.querySelector('#detail').textContent = shot.dataset.note || '拖动分隔线查看差异'
  refresh()
  choices.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.id === shot.dataset.id)))
  document.querySelector('#description').textContent = shot.dataset.description
  document.querySelector('#clock').textContent = shot.dataset.time
  document.querySelector('#replay').href = shot.dataset.link
}
const chapters = [...document.querySelectorAll('#chapters button')]
chapters.forEach((item) =>
  item.addEventListener('click', () => {
    choices[shots.findIndex((s) => s.dataset.street === item.dataset.group)].click()
  })
)
slider.addEventListener('input', refresh)
presets.forEach((btn) =>
  btn.addEventListener('click', () => {
    slider.value = btn.dataset.at
    refresh()
  })
)
choices.forEach((btn) =>
  btn.addEventListener('click', () => {
    select(btn.dataset.id)
    history.replaceState(null, '', '#' + btn.dataset.id)
  })
)
window.addEventListener('resize', refresh)
window.addEventListener('hashchange', () => select(location.hash.slice(1)))
select(location.hash.slice(1))
refresh()
