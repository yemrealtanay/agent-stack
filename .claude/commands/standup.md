Sprint standup özeti hazırla.

**1. Verileri çek (paralel)**
- `get_jira_issues` — aktif sprint, bana atanmış tüm issue'lar
  JQL: "assignee = currentUser() AND sprint in openSprints() ORDER BY status ASC"
- `get_todos` (filter: today) — bugünkü planım
- `get_todos` (filter: done) — dün tamamlananlar (completed_at >= dün)

**2. Standup özeti üret**

Şu formatta Türkçe:

---

## 📣 Standup — [Bugünün Tarihi]

### Dün Ne Yaptım?
- [Tamamlanan todo'lar ve kapatılan Jira ticket'ları]
- [Varsa önemli gelişmeler]

### Bugün Ne Yapacağım?
- [Bugünkü todo'lar öncelik sırasıyla]
- [Aktif sprint'ten üzerinde çalışılacak ticket'lar]

### Engelleyen Var Mı?
- [Blocked durumundaki ticket'lar — yoksa "Engelleyen yok"]

### Sprint İlerleme
- Toplam: X ticket | Tamamlanan: Y | Devam eden: Z | Başlanmayan: W
- [Sprint bitiş tarihine kadar risk var mı?]

---

**Kurallar:**
- Kısa ve öz — standup max 2 dakikada okunabilmeli
- Türkçe yaz
- Olmayan bilgiyi uydurma
