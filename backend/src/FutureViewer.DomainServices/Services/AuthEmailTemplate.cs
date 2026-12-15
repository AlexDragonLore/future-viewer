using System.Net;

namespace FutureViewer.DomainServices.Services;

/// <summary>Transactional email markup shared by registration and password recovery.</summary>
public static class AuthEmailTemplate
{
    public static string Verification(string link, bool hasPreview = false) => hasPreview
        ? Render(
            link,
            "Те же карты и полный ответ. Вводить вопрос ещё раз не нужно.",
            "Подтверждение почты",
            "Ваш расклад<br><em style='color:#f5ce94;'>уже готов</em>",
            "Подтвердите почту, чтобы бесплатно дочитать толкование. Те же карты откроются на любом устройстве. Повторять вопрос не нужно.",
            "Подтвердить почту и дочитать",
            "Расклад доступен сутки с момента создания. Ссылка для подтверждения почты действует 24 часа.",
            "Если вы не регистрировались, ничего делать не нужно. Никому не пересылайте ссылку.")
        : Render(
            link,
            "Один шаг до входа. Ссылка действует 24 часа.",
            "Регистрация",
            "Подтвердите<br><em style='color:#f5ce94;'>почту</em>",
            "Завершите регистрацию в «Вуали Грядущего». После входа вы сможете задать вопрос и сохранить ответ в истории.",
            "Подтвердить почту",
            "Ссылка действует 24 часа",
            "Если вы не регистрировались, ничего делать не нужно. Никому не пересылайте ссылку.");

    public static string PasswordReset(string link) => Render(
        link,
        "Ссылка для смены пароля действует 1 час. Если это не вы, ничего делать не нужно.",
        "Восстановление доступа",
        "Новый <em style='color:#f5ce94;'>пароль</em>",
        "Получен запрос на смену пароля в «Вуали Грядущего». Нажмите кнопку и придумайте новый пароль длиной от 8 до 128 символов.",
        "Задать новый пароль",
        "Ссылка действует 1 час",
        "Если вы не запрашивали смену пароля, не нажимайте кнопку. Ваш пароль останется прежним. Никому не пересылайте ссылку.");

    private static string Render(
        string link, string preheader, string eyebrow, string heading,
        string description, string action, string expiry, string notice)
    {
        if (!Uri.TryCreate(link, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
            throw new ArgumentException("An absolute HTTP(S) email action link is required.", nameof(link));

        var safeLink = WebUtility.HtmlEncode(link);
        var homeLink = WebUtility.HtmlEncode(uri.GetLeftPart(UriPartial.Authority));
        var domain = WebUtility.HtmlEncode(uri.Authority);

        // All copy above is static. Only the link and its origin come from configuration.
        // Inline styles and table layout keep the email usable when clients strip <style>.
        return $$"""
            <!doctype html>
            <html lang="ru">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <meta name="color-scheme" content="light">
              <title>{{action}} · Вуаль Грядущего</title>
              <style>
                @media only screen and (max-width: 480px) {
                  .email-outer { padding: 16px 8px !important; }
                  .email-section { padding: 22px 20px !important; }
                  .email-action { padding: 14px 8px !important; font-size: 15px !important; }
                  .email-heading { font-size: 32px !important; line-height: 36px !important; }
                }
              </style>
            </head>
            <body style="margin:0;padding:0;background-color:#f4f0f5;color:#30283e;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
              <div style="display:none;font-size:1px;line-height:1px;color:#f4f0f5;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">{{preheader}}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f0f5" style="width:100%;background-color:#f4f0f5;">
                <tr>
                  <td class="email-outer" align="center" style="padding:32px 16px;">
                    <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:560px;table-layout:fixed;background-color:#ffffff;border:1px solid #e9dfed;border-radius:20px;border-spacing:0;">
                      <tr>
                        <td class="email-section" bgcolor="#241931" style="padding:28px 36px 30px;background-color:#241931;border-radius:19px 19px 0 0;">
                          <p style="margin:0 0 21px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:20px;letter-spacing:2px;color:#eee5ff;"><span aria-hidden="true" style="color:#f5ce94;font-size:18px;">✦</span>&nbsp; ВУАЛЬ ГРЯДУЩЕГО</p>
                          <p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;letter-spacing:1px;color:#dfc38e;">{{eyebrow}}</p>
                          <h1 class="email-heading" style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:40px;line-height:45px;font-weight:normal;color:#ffffff;">{{heading}}</h1>
                        </td>
                      </tr>
                      <tr>
                        <td class="email-section" style="padding:26px 36px 27px;">
                          <p style="margin:0 0 19px;font-size:16px;line-height:26px;color:#544a62;">{{description}}</p>
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                            <tr>
                              <td align="center" bgcolor="#f5c98d" style="background-color:#f5c98d;border-radius:10px;mso-padding-alt:17px 20px;">
                                <a class="email-action" href="{{safeLink}}" style="display:block;padding:16px 16px;border:1px solid #efbc78;border-radius:10px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:22px;font-weight:bold;color:#291a2b;text-decoration:none;text-align:center;">{{action}}</a>
                              </td>
                            </tr>
                          </table>
                          <p style="margin:14px 0 19px;text-align:center;font-size:13px;line-height:20px;color:#65596e;">{{expiry}}</p>
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                            <tr>
                              <td style="padding:20px 0 0;border-top:1px solid #ece6f2;">
                                <p style="margin:0;font-size:13px;line-height:21px;color:#65596e;">{{notice}}</p>
                                <p style="margin:18px 0 3px;font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:28px;color:#3c2759;">Ваш Магистр <span aria-hidden="true" style="font-size:16px;color:#ad8744;">✦</span></p>
                                <p style="margin:0;font-size:12px;line-height:20px;letter-spacing:0.5px;color:#71627d;">Вуаль Грядущего</p>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td class="email-section" bgcolor="#faf8fd" style="padding:18px 36px 21px;background-color:#faf8fd;border-top:1px solid #ece6f2;border-radius:0 0 19px 19px;">
                          <p style="margin:0 0 7px;font-size:12px;line-height:19px;color:#62546e;">Если кнопка не открывается, скопируйте ссылку в браузер:</p>
                          <p style="margin:0;word-break:break-all;overflow-wrap:anywhere;font-size:12px;line-height:19px;"><a href="{{safeLink}}" style="color:#5c368c;text-decoration:underline;word-break:break-all;overflow-wrap:anywhere;">{{safeLink}}</a></p>
                        </td>
                      </tr>
                    </table>
                    <!--[if mso]></td></tr></table><![endif]-->
                    <p style="margin:20px 0 0;font-size:12px;line-height:18px;color:#74677c;">Сервисное письмо от <a href="{{homeLink}}" style="color:#756486;text-decoration:underline;">{{domain}}</a><br>Отвечать на это письмо не нужно.</p>
                  </td>
                </tr>
              </table>
            </body>
            </html>
            """;
    }
}
