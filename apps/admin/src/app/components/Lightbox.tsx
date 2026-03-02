import { Dialog, DialogContent, Stack, Typography } from '@mui/material';

type LightboxProps = {
  open: boolean;
  src?: string;
  caption?: string;
  onClose: () => void;
};

export function Lightbox({ open, src, caption, onClose }: LightboxProps) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="lg">
      <DialogContent>
        {src ? (
          <Stack spacing={1} alignItems="center">
            <img
              src={src}
              alt={caption ?? 'Preview'}
              className="max-w-[80vw] max-h-[80vh] object-contain rounded-lg"
            />
            {caption ? (
              <Typography variant="body2" color="text.secondary">
                {caption}
              </Typography>
            ) : null}
          </Stack>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export default Lightbox;
