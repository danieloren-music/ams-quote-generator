alter table user_settings
  alter column email_body_he set default E'שלום {{supplier}},\n\nנשמח לקבל הצעת מחיר לפריטים המפורטים בקובץ המצורף עבור {{project}} – {{category}}.\n\nנא לכלול בהצעה:\n• מחיר יחידה לכל מדרגת כמות: {{tiers}} מערכות\n• כמות מינימום להזמנה (MOQ)\n• זמן אספקה משוער\n\nקוד הבקשה: {{ref}}\nאפשר להשיב למייל זה ולציין את קוד הבקשה בנושא.\n\nתודה רבה,',
  alter column email_body_en set default E'Hello {{supplier}},\n\nPlease provide a quotation for the items in the attached file for {{project}} – {{category}}.\n\nPlease include:\n• Unit prices for each quantity tier: {{tiers}} systems\n• Minimum order quantity (MOQ)\n• Estimated lead time\n\nRequest reference: {{ref}}\nYou can reply to this email and keep the reference in the subject.\n\nThank you,';

update user_settings
set email_body_he = E'שלום {{supplier}},\n\nנשמח לקבל הצעת מחיר לפריטים המפורטים בקובץ המצורף עבור {{project}} – {{category}}.\n\nנא לכלול בהצעה:\n• מחיר יחידה לכל מדרגת כמות: {{tiers}} מערכות\n• כמות מינימום להזמנה (MOQ)\n• זמן אספקה משוער\n\nקוד הבקשה: {{ref}}\nאפשר להשיב למייל זה ולציין את קוד הבקשה בנושא.\n\nתודה רבה,'
where email_body_he = E'שלום {{supplier}},\n\nמצורף קובץ עם הפריטים הנדרשים. נודה לקבלת הצעת מחיר.\nנבקש מחיר ליחידה עבור הכמויות המצוינות בקובץ ({{tiers}} מערכות), כולל MOQ וזמן אספקה.\n\nאפשר להשיב להודעה זו עם הצעת המחיר.\n\nתודה,';

update user_settings
set email_body_en = E'Hello {{supplier}},\n\nPlease provide a quotation for the items in the attached file for {{project}} – {{category}}.\n\nPlease include:\n• Unit prices for each quantity tier: {{tiers}} systems\n• Minimum order quantity (MOQ)\n• Estimated lead time\n\nRequest reference: {{ref}}\nYou can reply to this email and keep the reference in the subject.\n\nThank you,'
where email_body_en = E'Hello {{supplier}},\n\nPlease find attached the list of required parts. We kindly ask for your quotation.\nPlease quote unit prices for the quantities listed in the file ({{tiers}} systems), including MOQ and lead time.\n\nYou can reply to this email with your quotation.\n\nThank you,';
