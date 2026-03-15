Bir Jira ticket'ı için kod çözümü üret.

Kullanıcıdan ticket key al (örn: SP-123) veya güncel context'ten bul.

**1. Ticket detaylarını çek**
`get_jira_issues` ile:
- JQL: "key = [TICKET_KEY]"

**2. Kod bağlamını bul**
`search_code` ile birden fazla query çalıştır (paralel):
- Ticket summary'den teknik terimler
- Description'dan servis/model adları
- Labels'dan keyword'ler

**3. Kod çözümü üret**

Şu formatta Türkçe Markdown:

---

## 🔧 [KEY] — Kod Çözümü

### Yaklaşım
[Max 3 cümle — ne yapılacak ve neden bu yaklaşım]

### Değiştirilecek Dosyalar
(SADECE search_code sonuçlarında gelen dosyalar!)
| Dosya | Değişiklik Türü |
|-------|-----------------|
| repo:path | ekleme/değişiklik/silme |

### Kod Değişiklikleri

#### `repo:path` (satır X-Y)
```language
[Tam, çalışabilir kod — pseudocode değil]
```

### Test Önerileri
1. [Somut test senaryosu]
2. [Edge case testi]
3. [Regression testi]

### Riskler & Dikkat Edilecekler
- [Risk 1: migration, breaking change, performance vb.]
- [Risk 2]

---

**Kesin Kurallar:**
- Sadece search_code sonuçlarında görünen dosyalara referans ver
- Var olmayan endpoint, tablo, fonksiyon icat etme
- Kod blokları tam ve çalışabilir olmalı
- Türkçe yaz

**4. Onay kuyruğu**
Çözüm üretildikten sonra: kullanıcıya bunu `create_todo` ile takibe almak isteyip istemediğini sor.
