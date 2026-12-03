# Gymlogg

En enkel gymloggare för iPhone som fungerar helt offline. All data sparas bara i din telefon. Det finns ingen server och ingen inloggning.

**Startsidan** visar dagens peppande citat (nytt varje dag), hur många pass du kört denna vecka (måndag–söndag) och dina senaste pass. Ett pass räknas när minst ett set är loggat.

**Mallar:** Tryck på **＋ Ny mall**, ge den ett namn och lägg till övningar. Du kan också öppna ett pass och trycka **Spara passet som mall**. Tryck sedan på en mall på startsidan för att starta ett pass med alla övningar ifyllda. Set och reps fyller du i under passet, och förra gångens siffror syns som hjälp. Med **✎** ändrar du en mall.

**Så funkar det:** Tryck på **Starta tomt pass** och lägg till en övning. Tryck sedan **＋ Set** och skriv in vikt och reps. Nästa set loggar du med **Kopiera förra setet** och justerar bara det som ändrats. Grå siffror i tomma fält visar vad du körde förra gången. **D** markerar drop-set och **F** markerar set till failure. Två övningar blir ett superset när du trycker **⛓ Kör som superset** mellan dem. Under **⋯** på en övning kan du byta namn, flytta eller ta bort den. Ett set tar du bort genom att trycka två gånger på **✕**.

---

## a) Lägg upp appen gratis på GitHub Pages

Du behöver ett gratis GitHub-konto. Skapa ett på <https://github.com/signup> om du inte redan har ett.

1. Logga in på **github.com** och tryck på **＋** uppe till höger. Välj **New repository**.
2. Skriv `gymlogg` som **Repository name**.
3. Välj **Public**. GitHub Pages är gratis för publika repon. Ingen kan se din träningsdata, den finns bara i telefonen.
4. Tryck på **Create repository**.
5. Klicka på länken **uploading an existing file** på nästa sida.
6. Dra in **alla** filerna i mappen: `index.html`, `app.js`, `style.css`, `manifest.json`, `service-worker.js`, `icon-180.png`, `icon-512.png` (och gärna `README.md`). Tryck sedan på **Commit changes**.
7. Gå till **Settings** (kugghjulet i repots meny). Välj **Pages** i menyn till vänster.
8. Välj **Deploy from a branch** under **Build and deployment → Source**. Välj sedan **Branch: `main`** och mappen **`/ (root)`** och tryck på **Save**.
9. Vänta 1–2 minuter och ladda om sidan. Överst visas nu adressen, ungefär `https://DITT-ANVÄNDARNAMN.github.io/gymlogg/`. Det är din app.

**Uppdatera appen senare:** Ladda upp den ändrade filen på samma sätt, så att den ersätter den gamla. Öppna sedan appen två gånger. Första gången hämtas den nya versionen i bakgrunden och andra gången används den. Vid större ändringar kan du också ändra `gymlogg-v1` till `gymlogg-v2` i `service-worker.js`.

## b) Lägg till appen på hemskärmen (Safari på iPhone)

1. Öppna adressen från steg 9 i **Safari**. Det måste vara Safari, inte Chrome.
2. Tryck på **dela-knappen**, rutan med en pil uppåt. Den finns längst ned eller i adressfältet.
3. Scrolla ned och välj **Lägg till på hemskärmen**. Låt namnet vara **Gymlogg** och tryck på **Lägg till**.
4. Starta appen från ikonen på hemskärmen. Den öppnas då i helskärm utan Safaris adressfält och fungerar utan internet.

> Tips: Logga alltid via ikonen på hemskärmen. Data som sparats i appen och data som sparats i vanliga Safari hålls isär.

## c) Backup med export och import

Din data finns bara i telefonen. Om du tar bort appen från hemskärmen, eller rensar webbplatsdata i Safari, försvinner den. Ta därför backup regelbundet, till exempel en gång i veckan. Appen påminner dig om det.

**Exportera**
1. Tryck på **Backup** uppe till höger på startsidan.
2. Tryck på **Exportera data (JSON)**. iOS dela-meny öppnas.
3. Välj **Spara i Filer** och sedan till exempel **iCloud Drive**. Du kan också mejla filen till dig själv. Filen heter `gymlogg-backup-ÅÅÅÅ-MM-DD.json`.

**Importera** (t.ex. på en ny telefon)
1. Tryck på **Backup → Importera från fil** och välj backupfilen.
2. Om det redan finns data i appen frågar den först om du vill ersätta den. Importen **ersätter** all befintlig data, den slås inte ihop.
