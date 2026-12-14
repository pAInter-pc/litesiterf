(function () {
  'use strict';

  /* Аналитика: события без cookies и без персональных данных.
     События попадают в window.clinicAnalytics (очередь), в window.dataLayer
     и в CustomEvent 'clinic:event'. Подключение Метрики, GA4 или PostHog:
     слушайте 'clinic:event' или уже существующий dataLayer, код страницы не меняется. */
  var queue = window.clinicAnalytics = window.clinicAnalytics || [];
  function track(name, params) {
    var data = { event: name, page: location.pathname, ts: new Date().toISOString() };
    if (params) {
      for (var key in params) {
        if (Object.prototype.hasOwnProperty.call(params, key)) data[key] = params[key];
      }
    }
    queue.push(data);
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(data);
    document.dispatchEvent(new CustomEvent('clinic:event', { detail: data }));
  }
  window.clinicTrack = track;

  var referrerHost = 'direct';
  try {
    if (document.referrer) referrerHost = new URL(document.referrer).hostname;
  } catch (e) {}
  track('page_view', { referrer_host: referrerHost });

  // баннер о cookie и локальном хранилище
  (function cookieNotice() {
    var KEY = 'clinic-cookie-ok';
    try {
      if (localStorage.getItem(KEY) === '1') return;
    } catch (e) {}

    var bar = document.createElement('div');
    bar.className = 'cookie-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Файлы cookie');

    var text = document.createElement('p');
    text.textContent = 'Мы используем файлы cookie и локальное хранилище, чтобы сайт работал корректно и запоминал ваши настройки. Продолжая просмотр, вы соглашаетесь с этим. Подробнее — в ';
    var policy = document.createElement('a');
    policy.href = 'politika-konfidencialnosti.html';
    policy.textContent = 'политике конфиденциальности';
    text.appendChild(policy);
    text.appendChild(document.createTextNode('.'));

    var ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'btn btn-sm';
    ok.textContent = 'Понятно';
    ok.addEventListener('click', function () {
      try {
        localStorage.setItem(KEY, '1');
      } catch (e) {}
      if (bar.parentNode) bar.parentNode.removeChild(bar);
    });

    bar.appendChild(text);
    bar.appendChild(ok);
    document.body.appendChild(bar);
  })();

  // мобильное меню
  var burger = document.getElementById('burger');
  var menu = document.getElementById('mobileMenu');
  if (burger && menu) {
    burger.addEventListener('click', function () {
      var open = menu.classList.toggle('open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    menu.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () {
        menu.classList.remove('open');
        burger.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // подбор по задаче
  var chips = document.querySelectorAll('.task-chip');
  var panels = document.querySelectorAll('.task-panel');
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      chips.forEach(function (c) {
        c.classList.remove('active');
        c.setAttribute('aria-selected', 'false');
      });
      panels.forEach(function (p) { p.classList.remove('active'); });
      chip.classList.add('active');
      chip.setAttribute('aria-selected', 'true');
      var panel = document.querySelector('.task-panel[data-panel="' + chip.dataset.task + '"]');
      if (panel) panel.classList.add('active');
      track('task_select', { task: chip.dataset.task });
    });
  });

  // появление блоков
  var items = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add('in'); });
  }

  // просмотр разделов — один раз на раздел за визит
  if ('IntersectionObserver' in window) {
    var seen = {};
    var sio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var id = e.target.id;
        if (id && !seen[id]) {
          seen[id] = true;
          track('section_view', { section: id });
        }
        sio.unobserve(e.target);
      });
    }, { threshold: 0.35 });
    document.querySelectorAll('main section[id]').forEach(function (s) { sio.observe(s); });
  }

  // клики по контактам и CTA
  document.addEventListener('click', function (ev) {
    var target = ev.target;
    var a = target && target.closest ? target.closest('a') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href.indexOf('tel:') === 0) track('cta_click', { cta: 'phone' });
    else if (href.indexOf('https://wa.me/') === 0) track('cta_click', { cta: 'whatsapp' });
    else if (href.indexOf('https://t.me/') === 0) track('cta_click', { cta: 'telegram' });
    else if (href.indexOf('https://max.ru/') === 0 || href.indexOf('https://web.max.ru/') === 0) track('cta_click', { cta: 'max' });
    else if (href.indexOf('mailto:') === 0) track('cta_click', { cta: 'email' });
    else if (href.indexOf('https://2gis.ru/') === 0) track('cta_click', { cta: '2gis' });
    else if (href === '#booking' || href.indexOf('kontakty.html') === 0) track('cta_click', { cta: 'booking' });
  }, true);

  // раскрытие вопросов
  document.querySelectorAll('details').forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (!d.open) return;
      var title = d.querySelector('.acc-title');
      track('accordion_open', { question: title ? title.textContent.trim().slice(0, 80) : '' });
    });
  });

  // заявка
  var form = document.getElementById('bookingForm');
  if (!form) return;

  var started = false;
  var status = document.getElementById('formMsg');

  // предвыбор услуги из адреса: kontakty.html?usluga=morpheus-8
  (function preselectService() {
    var map = {
      'morpheus-8': 'Morpheus 8',
      'smas': 'SMAS-лифтинг',
      'co2': 'Лазерная шлифовка CO₂',
      'niti': 'Лифтинговые нити',
      'liporedukciya': 'Липоредукция подбородка',
      'inekcii': 'Инъекции: губы / биоревитализация',
      'botoks': 'Ботулинотерапия',
      'chistka': 'Чистка лица / пилинг',
      'epilyaciya': 'Лазерная эпиляция',
      'massazh': 'Массаж'
    };
    var select = document.getElementById('service');
    if (!select) return;
    var key = '';
    try {
      key = new URLSearchParams(location.search).get('usluga') || '';
    } catch (e) {}
    var want = map[key];
    if (!want) return;
    for (var i = 0; i < select.options.length; i++) {
      if (select.options[i].text === want) {
        select.selectedIndex = i;
        break;
      }
    }
  })();

  form.addEventListener('input', function () {
    if (started) return;
    started = true;
    track('form_start');
  });

  function setError(input, text) {
    var id = input.getAttribute('aria-describedby');
    var err = id ? document.getElementById(id) : null;
    if (err) {
      err.textContent = text;
      err.hidden = !text;
    }
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
  }

  function digitCount(value) {
    var digits = value.match(/\d/g);
    return digits ? digits.length : 0;
  }

  function validate() {
    var name = document.getElementById('name');
    var phone = document.getElementById('phone');
    var consent = document.getElementById('consent');
    var ok = true;
    if (!name || name.value.trim().length < 2) {
      if (name) setError(name, 'Укажите имя — хотя бы две буквы.');
      ok = false;
    } else {
      setError(name, '');
    }
    if (!phone || digitCount(phone.value) < 10) {
      if (phone) setError(phone, 'Укажите телефон — не меньше 10 цифр.');
      ok = false;
    } else {
      setError(phone, '');
    }
    if (!consent || !consent.checked) {
      if (consent) setError(consent, 'Отметьте согласие на обработку персональных данных.');
      ok = false;
    } else {
      setError(consent, '');
    }
    return ok;
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();

    var honey = document.getElementById('company');
    if (honey && honey.value) {
      track('form_blocked', { reason: 'honeypot' });
      return;
    }

    if (!validate()) {
      var invalid = form.querySelector('[aria-invalid="true"]');
      if (invalid) invalid.focus();
      if (status) {
        status.textContent = 'Проверьте имя, телефон и согласие на обработку данных — без них заявка не уйдёт.';
        status.hidden = false;
      }
      track('form_error', { field: invalid ? invalid.id : 'unknown' });
      return;
    }

    var name = document.getElementById('name').value.trim();
    var phone = document.getElementById('phone').value.trim();
    var serviceEl = document.getElementById('service');
    var service = serviceEl ? serviceEl.value : 'Не знаю — нужна консультация';
    var commentEl = document.getElementById('comment');
    var comment = commentEl ? commentEl.value.trim() : '';

    var lines = ['Здравствуйте! Хочу записаться в клинику Натальи Мартынцевой.'];
    lines.push('Имя: ' + name);
    lines.push('Телефон: ' + phone);
    lines.push('Интересует: ' + service);
    if (comment) lines.push('Комментарий: ' + comment);
    lines.push('Удобный филиал подскажите, пожалуйста.');

    var text = lines.join('\n');
    var channel = (ev.submitter && ev.submitter.value) || 'whatsapp';
    var url;

    if (channel === 'telegram') {
      url = 'https://t.me/share/url?url=' + encodeURIComponent(location.origin + '/') + '&text=' + encodeURIComponent(text);
    } else if (channel === 'email') {
      url = 'mailto:iskushenie_kem@mail.ru?subject=' + encodeURIComponent('Заявка с сайта клиники') + '&body=' + encodeURIComponent(text);
    } else {
      channel = 'whatsapp';
      url = 'https://wa.me/79059952855?text=' + encodeURIComponent(text);
    }

    track('form_submit', { channel: channel });

    var win = window.open(url, '_blank', 'noopener');
    if (status) {
      if (!win) {
        status.textContent = 'Браузер заблокировал окно. Позвоните: +7 905 995-28-55 или напишите в WhatsApp вручную.';
        track('form_error', { field: 'popup_blocked' });
      } else {
        status.textContent = 'Открыли ' + (channel === 'telegram' ? 'Telegram' : channel === 'email' ? 'почтовую программу' : 'WhatsApp') +
          ' с готовым текстом заявки. Если окно не появилось — позвоните по телефону в блоке контактов.';
      }
      status.hidden = false;
    }
  });
})();
