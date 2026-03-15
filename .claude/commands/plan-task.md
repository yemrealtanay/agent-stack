Yeni bir iş/görev planla.

Kullanıcının açıkladığı işi analiz et ve şu adımları yap:

**1. İşi analiz et**
- Kullanıcının açıklamasından işi anla
- Alt görevlere böl (maksimum 5-7 somut adım)
- Her adım için öncelik (1=kritik, 2=yüksek, 3=normal) ve tahmini süre belirle
- Bugün veya yakın vadede yapılacaklar için due_date öner

**2. Jira ticket kontrol**
- `get_jira_issues` ile ilgili mevcut ticket var mı kontrol et
- JQL: "text ~ 'konu_kelimesi' AND assignee = currentUser() ORDER BY created DESC"

**3. Todoları oluştur**
- Her alt görev için `create_todo` çağır
- jira_key varsa ekle, yoksa null bırak

**4. Jira ticket oluştur (gerekirse)**
- Mevcut ticket yoksa ve iş Jira'da takip edilmeli ise `create_jira_issue` çağır (DRY_RUN kontrol edilir)
- Ticket summary: kısa ve net
- Description: ne yapılacak, neden, acceptance criteria

**5. Özet sun**
Şu formatta Türkçe özet:

---

## ✅ Plan Oluşturuldu

**İş:** [İsim]

### Oluşturulan Todo'lar:
| # | Görev | Öncelik | Tarih |
|---|-------|---------|-------|
| [id] | [başlık] | P[1-4] | [tarih] |

### Jira:
- [Yeni oluşturuldu / Mevcut ticket] → [KEY veya DRY RUN durumu]

### Önerilen Başlangıç:
[İlk yapılması gereken adım ve neden]

---

Kurallar:
- Türkçe yaz
- Gerçekçi ve somut adımlar oluştur
- Belirsiz görevler oluşturma, her todo tek bir aksiyonu tanımlamalı
