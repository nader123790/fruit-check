# 🍊 فحص جودة الفاكهة (Fruit Quality Check)

موقع بيشتغل على الموبايل: صوّر فاكهة، والموديل يقولك نوعها وهل هي سليمة ولا بايظة، ويقترح: بيع / افحص بإيدك / ارمي، مع تحليل قرار بالفلوس (EV / Maximin / Minimax regret).

- الموديل (EfficientNet-B0، نسخة v3) بيشتغل **جوه المتصفح نفسه** بـ onnxruntime-web، فالصور مش بتتبعت لأي سيرفر.
- بيعرف 6 أنواع بس: تفاح، موز، جوافة، ليمون، برتقال، رمان.
- على 57 صورة من النت ما شافهاش قبل كده: صح في النوع والحالة مع بعض حوالي 68%، وصح في «سليمة ولا بايظة» حوالي 90%.
- الأسعار في الجدول أمثلة افتراضية، مش أسعار سوق.

Course project (Decision Support Systems). Data: FruitNet (Meshram & Patil 2022, CC BY 4.0), Fresh and Rotten Fruits (Mendeley bdd69gyhv8, CC BY 4.0), LemonVarities (Mendeley mygrsk3vyb, CC BY 4.0), Wikimedia Commons backgrounds.
