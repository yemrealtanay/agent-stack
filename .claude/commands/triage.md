Jira Service Desk ticket'larını triage et.

**1. Ticket'ları çek**
`get_jira_issues` ile:
- JQL: "project = NEW AND assignee = currentUser() AND statusCategory != Done ORDER BY priority DESC"

**2. Kod bağlamını al (eğer ENABLE_CODE_CONTEXT=true)**
Her ticket için `search_code` ile ilgili kod bağlamını bul.
- Query: ticket summary + description'dan önemli teknik terimler

**3. Her ticket için triage analizi yap**

Aşağıdaki formatta Türkçe Markdown çıktı üret:

---

### `KEY`

**Key & Summary:** `KEY` - `SUMMARY`

**Öncelik:** Jira: [priority] | [P0/P1/P2/P3]
(Highest→P0, High→P1, Medium→P2, Low→P3)

**Kategori:** [issueType] / [labels]

**Next Action:** [TEK somut mühendislik adımı — soyut kelimeler yok, exact yüzey belirt]

**Teknik Bağlam:** [varsa: hangi dosya/servis, hangi akış, kod bağlamından çıkarılmış hipotez]

**Müşteri Cevap Taslağı:** [1-3 cümle, problemi ve beklenen davranışı yeniden ifade et, fix vaat etme]

**Sorulacak Sorular:** [varsa max 2, yoksa "Gerek yok"]

---

**Kurallar (kesinlikle uy):**
- Sadece ticket'taki bilgileri kullan — icat etme
- "incelemek", "bakmak", "araştırmak" gibi belirsiz eylemler yasak
- Kod bağlamı varsa kaynak göster: `repo:path:startLine-endLine`
- Bilgi eksikse "Bilgi eksik" yaz, tahmin etme

**4. Aksiyonlar (DRY_RUN kontrolü)**
DRY_RUN=true ise her ticket için `create_jira_comment` çağır (taslak/onay kuyruğuna gider).
