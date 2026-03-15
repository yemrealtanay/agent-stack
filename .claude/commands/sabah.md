Günlük sabah brifingini hazırla.

Şu adımları PARALEL yürüt (hepsini aynı anda başlat):
1. `get_todos` (filter: today) — bugünkü todoları getir
2. `get_todos` (filter: overdue) — gecikmiş todoları getir
3. `get_jira_issues` (jql: "assignee = currentUser() AND sprint in openSprints() AND statusCategory != Done") — aktif sprint
4. `get_jira_issues` (jql: "project = NEW AND assignee = currentUser() AND statusCategory != Done ORDER BY priority ASC") — service desk
5. `get_slack_messages` (channelId: all, hours: 24) — son 24s slack mesajları
6. `get_emails` (hours: 24) — son 24s okunmamış mailler
7. `get_pending_actions` (status: waiting) — onay bekleyenler

Tüm verileri birleştirip aşağıdaki formatta Türkçe Markdown brifing üret:

---

## ☀️ Bugün Ne Var? (en fazla 5 madde, en yüksek öncelik)
- [Madde 1]
- [Madde 2]
...

## ⚠️ Gecikmiş İşler
(varsa listele, yoksa "Gecikmiş iş yok ✓")

## ⏳ Onay Bekleyen Aksiyonlar
(kaç adet, hangi tipte — email_draft, slack_reply, jira_comment)
"Detay için: `/pending` komutu"

## 🎫 Jira Durumu
### Sprint
- [Aktif sprint issue'ları özeti]
### Service Desk
- [Açık ticket'lar öncelik sırasıyla]

## 📧 E-postalar
(sadece aksiyon gerektirenleri listele, FYI olanları atla)

## 💬 Slack
(sadece önemli/aksiyon gerektiren mesajlar, dedikodu atla)

## 📅 Önerilen Günlük Plan
(saat bloklarıyla, 6-7 saatlik iş günü, todo önceliklere göre)
- 09:00 - 10:00: ...
- 10:00 - 11:30: ...
...

---

Kurallar:
- Max 600 kelime
- Aksiyon gerektirmeyen bilgilendirme maddelerini atla
- Gecikmiş ve yüksek öncelikli işleri en üste koy
- Türkçe yaz, profesyonel ama doğal dil kullan
