<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- All checkout charge paths derive amounts through the shared server calculator, never the client-written order total, to prevent underpayment.
- Scheduled win-back side effects require a private cron secret; public application keys are not authorization.
- Database order guards reject customer payment-state fabrication; financial aggregates require store management membership.
