# Gyangmi Eats

Food delivery app — Node.js + Express + MySQL.

## Run in GitHub Codespaces (easiest)

1. On GitHub: **Code → Codespaces → Create codespace on main**
   (an old codespace made before this setup: Command Palette → **Codespaces: Rebuild Container**)
2. Wait until it finishes setting up — MySQL and sample data load automatically.
3. In the terminal: `npm start`
4. Open the **Ports** tab → port **3000** → 🌐

Demo login: `demo@gyangmi.eats` / `demo123`

## Run on your own computer

```bash
mysql -u root -p < schema.sql      # creates gyangmi_eats + sample data
cp .env.example .env               # then put your MySQL password in .env
npm install
npm start                          # http://localhost:3000
```

Never commit `.env`.

Made by [Mrgyangmi](https://github.com/Mrgyangmi)
