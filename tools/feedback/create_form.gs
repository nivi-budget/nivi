// Makes the feedback form and its sheet, once, in the Google account of whoever
// runs it: script.google.com, New project, paste this, Run. The log then has the
// lines for `messages.json`. docs/MESSAGES.md has the steps.
function createNiviFeedbackForm() {
  var form = FormApp.create('Nivi feedback');
  form.setDescription('Ideas and faults about the Nivi budget app. Please leave out names, amounts and account numbers.');
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false);
  var ids = {};
  ids.text = form.addParagraphTextItem().setTitle('Message').setRequired(true).getId();
  ids.kind = form.addTextItem().setTitle('Kind (idea, fault, other)').getId();
  ids.page = form.addTextItem().setTitle('Where in the app').getId();
  ids.contact = form.addTextItem().setTitle('Email for an answer').getId();
  ids.version = form.addTextItem().setTitle('App version').getId();
  var sheet = SpreadsheetApp.create('Nivi feedback (answers)');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());
  // Google may leave a new form closed until it is published.
  form.setPublished(true);

  // A prefilled link is the only place that names the fields as a sender needs them.
  var filled = form.createResponse();
  Object.keys(ids).forEach(function (key) {
    var item = form.getItemById(ids[key]);
    var typed = key === 'text' ? item.asParagraphTextItem() : item.asTextItem();
    filled.withItemResponse(typed.createResponse('nivi-' + key));
  });
  var link = filled.toPrefilledUrl();
  var out = { url: form.getPublishedUrl().replace(/\/viewform.*$/, '/formResponse') };
  Object.keys(ids).forEach(function (key) {
    out[key] = 'entry.' + new RegExp('entry\\.(\\d+)=nivi-' + key + '(?:&|$)').exec(link)[1];
  });
  Logger.log('"feedback": ' + JSON.stringify(out, null, 2));
  Logger.log('Edit the form: ' + form.getEditUrl());
  Logger.log('The answers: ' + sheet.getUrl());
}
