(() => {
  const { helpCopy, bilingual, english } = RetroCrt;
  const topics = document.getElementById("topics")!;
  const history = document.querySelector("ul")!;
  type Line = readonly [string, string, string];
  function line([zh, en, tw]: Line) {
    return english() ? en : RetroCrt.language === "zh-TW" ? tw : zh;
  }
  function heading(text: Line) {
    return bilingual() ? text[0] + " / " + text[1] : line(text);
  }
  function paragraph(text: string, lang: string) {
    const element = document.createElement("p");
    element.lang = lang;
    element.textContent = text;
    return element;
  }
  void RetroCrt.watchAppearance(() => {
    RetroCrt.applyAppearance(document.documentElement);
    document.title = document.querySelector("h1")!.textContent = "GlowCRT · " + heading(helpCopy.title);
    document.querySelector("a")!.textContent = heading(helpCopy.settings);
    document.querySelector("h2")!.textContent = heading(helpCopy.changes);
    topics.replaceChildren(
      ...helpCopy.topics.flatMap((text) =>
        bilingual()
          ? [paragraph(text[0], "zh-CN"), paragraph(text[1], "en")]
          : [paragraph(line(text), document.documentElement.lang)],
      ),
    );
    history.replaceChildren(
      ...helpCopy.history.map((text) => {
        const li = document.createElement("li");
        li.textContent = line(text);
        if (bilingual()) {
          const translation = document.createElement("span");
          translation.lang = "en";
          translation.textContent = text[1].split(" · ").slice(1).join(" · ");
          li.append(" ", translation);
        }
        return li;
      }),
    );
  });
})();
